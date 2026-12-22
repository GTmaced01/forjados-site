#!/usr/bin/env python3
"""Local-only document triage. Never verifies signatures or confirms a bank credit."""
import hashlib
import json
import re
import subprocess
import tempfile
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
import sys

ENDPOINT = "https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/document-review"
MAX_BYTES = 5 * 1024 * 1024
BRT = timezone(timedelta(hours=-3))
KEY_FILE = Path("/run/secrets/document-key")
NAME_RE = re.compile(r"^[^\W\d_]+(?:[ .,&'’()/\-]+[^\W\d_]+)*[. ]*$", re.UNICODE)
MONTHS = dict(janeiro=1, fevereiro=2, marco=3, abril=4, maio=5, junho=6, julho=7, agosto=8, setembro=9, outubro=10, novembro=11, dezembro=12)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def normalized(text):
    return " ".join(re.sub(r"[^a-z0-9]+"," ",unicodedata.normalize("NFD",str(text)).encode("ascii","ignore").decode().lower()).split())

def safe_name(value):
    value=" ".join(value.strip(" :\t–-").split())
    if not 2<=len(value)<=140 or not NAME_RE.fullmatch(value): return None
    n=normalized(value)
    if re.search(r"\b(cpf|cnpj|agencia|conta|chave|banco|instituicao|valor|data|horario|transacao|pagamento|comprovante|dados|nome|pix|recebedor|pagador|destinatario|favorecido|beneficiario|origem|destino|transferencia|informacoes|identificador|autenticacao)\b",n):return None
    if len(n.split())<2:return None
    return value

def labeled_name(lines,labels):
    for i,line in enumerate(lines):
        raw=unicodedata.normalize("NFD",line).encode("ascii","ignore").decode()
        m=re.match(r"^\s*(?:"+labels+r")(?=\s|:|-|$)\s*(?::|-|\s{2,})?\s*(.*?)\s*$",raw,re.I)
        if not m:continue
        suffix=m.group(1).strip()
        if suffix:
            # Use a strict same-line field; don't infer a name from a bank or account line.
            candidate=safe_name(suffix)
            if candidate:return candidate
        for nxt in lines[i+1:i+5]:
            if re.match(r"^\s*(?:dados (?:de|do|da)|pagador|recebedor|destinatario|favorecido|beneficiario|para|de)\s*[:\-]?",normalized(nxt)):break
            n=re.match(r"^\s*nome(?: completo|\/razao social| ou razao social)?\s*[:\-]?\s*(.+)$",nxt,re.I)
            candidate=safe_name(n.group(1) if n else nxt)
            if candidate:return candidate
    return None

def cents(value):
    value=value.replace("R$","").replace(" ","").replace(".","")
    if not re.fullmatch(r"\d{1,8},\d{2}",value):return None
    whole,decimal=value.split(",")
    v=int(whole)*100+int(decimal)
    return v if 0<v<=99999999 else None

def amount_from(lines):
    values=[]
    for i,line in enumerate(lines):
        n=normalized(line)
        if re.match(r"^(valor(?: total| pago| da transacao| transferido| do pix| recebido| da transferencia)?)(?: |$)",n):
            hits=re.findall(r"(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}|\d{1,8},\d{2}",line)
            if not hits and i+1<len(lines):
                hits=re.findall(r"(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}|\d{1,8},\d{2}",lines[i+1])
            values += [cents(v) for v in hits if cents(v) is not None]
    if not values:
        values=[cents(v) for v in re.findall(r"R\$\s*(?:\d{1,3}(?:\.\d{3})*|\d{1,8}),\d{2}","\n".join(lines))]
        values=[v for v in values if v is not None]
    return values[0] if values and len(set(values))==1 else None

def date_from(text):
    candidates=[]
    for d,m,y in re.findall(r"(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)",text):
        try:candidates.append(datetime(int(y),int(m),int(d)).date().isoformat())
        except ValueError:pass
    low=unicodedata.normalize("NFD",text).encode("ascii","ignore").decode().lower()
    for d,m,y in re.findall(r"\b(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(\d{4})\b",low):
        try:
            if m in MONTHS:candidates.append(datetime(int(y),MONTHS[m],int(d)).date().isoformat())
        except ValueError:pass
    date=candidates[0] if candidates and len(set(candidates))==1 else None
    times=list(set(re.findall(r"(?<!\d)(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?!\d)",text)))
    return date,times[0] if len(times)==1 else None

def compare(actual,expected):
    if not expected:return "unavailable"
    if not actual:return "not_found"
    return "match" if normalized(actual)==normalized(expected) else "different"

def contains_full(text,expected):
    if not expected:return "not_applicable"
    return "match" if " "+normalized(expected)+" " in " "+normalized(text)+" " else "not_found"

def analyze(text,job,method,pages):
    text=text[:160000]
    r={"method":method,"pages":pages}
    if len(normalized(text))<10:
        r["issue"]="unreadable"
    if job["kind"]!="comprovante":
        r["nameCheck"]=contains_full(text,job.get("name"))
        r["churchCheck"]=contains_full(text,job.get("church")) if job["kind"]=="pastoral" else "not_applicable"
        return r,None
    lines=[s.strip() for s in text.splitlines() if s.strip()]
    payee=labeled_name(lines,r"recebedor|destinat[aá]rio|favorecido|benefici[aá]rio|dados (?:de quem recebeu|do recebedor|do destinatario|da conta destino)|nome (?:do recebedor|do destinatario)|para")
    payer=labeled_name(lines,r"pagador|remetente|ordenante|dados (?:de quem pagou|do pagador|da conta origem)|nome do pagador|de")
    amount=amount_from(lines)
    if payee:r["recipient"]=payee
    if payer:r["payer"]=payer
    if amount is not None:r["amount"]=amount
    if job.get("recipient"):r["expectedRecipient"]=str(job["recipient"])[:140]
    if isinstance(job.get("amount"),int):r["expectedAmount"]=job["amount"]
    if job.get("amountBasis"):r["amountBasis"]=job["amountBasis"]
    r["recipientCheck"]=compare(payee,job.get("recipient"))
    r["payerCheck"]=compare(payer,job.get("name"))
    r["amountCheck"]="unavailable" if job.get("amount") is None else "not_found" if amount is None else "match" if amount==job["amount"] else "different"
    date,hour=date_from(text)
    if date:r["date"]=date
    if hour:r["time"]=hour
    r["dateCheck"]="not_found"
    if date:
        try:
            received=datetime.fromisoformat(str(job["submittedAt"]).replace("Z","+00:00"))
            d=datetime.fromisoformat(date+"T"+(hour or "00:00")).replace(tzinfo=BRT)
            r["dateCheck"]="different" if d>received+timedelta(minutes=15) else "match"
        except (ValueError,KeyError,TypeError):r["dateCheck"]="unavailable"
    n=normalized(text)
    if re.search(r"\b(agendamento|agendado|agendada|programado|programada|a realizar)\b",n):status="scheduled"
    elif re.search(r"\b(cancelado|cancelada|recusado|recusada|nao realizado|nao concluido|falha|estornado|estornada)\b",n):status="failed"
    elif re.search(r"\b(concluido|concluida|realizado com sucesso|efetivado|efetivada|pago|transferencia realizada)\b",n):status="completed"
    else:status="unknown"
    r["transactionStatus"]=status
    matches=set(x.upper() for x in re.findall(r"(?<![A-Za-z0-9])E\d{8}[A-Za-z0-9]{23}(?![A-Za-z0-9])",text,re.I))
    tx=hashlib.sha256(next(iter(matches)).encode()).hexdigest() if len(matches)==1 else None
    return r,tx

def run(args,timeout=45):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=timeout,check=False)
    if p.returncode!=0:raise ValueError("parse_failure")
    return p.stdout[:160000].decode("utf-8",errors="replace")

def extract(data,kind):
    with tempfile.TemporaryDirectory(prefix="forjados-doc-") as folder:
        path=Path(folder)
        if data[:5]==b"%PDF-":
            f=path/"input.pdf";f.write_bytes(data)
            info=run(["pdfinfo",str(f)])
            match=re.search(r"^Pages:\s+(\d+)",info,re.M)
            if not match:raise ValueError("parser_error")
            pages=int(match.group(1))
            if pages<1 or pages>5:return "", "none", pages, "too_many_pages"
            try:text=run(["pdftotext","-f","1","-l",str(pages),"-layout",str(f),"-"])
            except Exception:text=""
            if kind=="comprovante" and len(normalized(text))>=80:return text,"text",pages,None
            run(["pdftoppm","-f","1","-l",str(pages),"-scale-to","1800","-png",str(f),str(path/"page")],60)
            parts=[text]
            for item in sorted(path.glob("page-*.png")):
                try:parts.append(run(["tesseract",str(item),"stdout","-l","por+eng","--psm","6"],40))
                except Exception:pass
            return "\n".join(parts),"ocr",pages,None
        if data[:3]==b"\xff\xd8\xff":ext=".jpg"
        elif data[:8]==b"\x89PNG\r\n\x1a\n":ext=".png"
        elif data[:4]==b"RIFF" and data[8:12]==b"WEBP":ext=".webp"
        else:return "","none",0,"unsupported"
        f=path/("input"+ext);f.write_bytes(data)
        return run(["tesseract",str(f),"stdout","-l","por+eng","--psm","6"],60),"ocr",1,None

def call(key,body,binary=False):
    req=Request(ENDPOINT,data=json.dumps(body,separators=(",",":")).encode(),headers={"Content-Type":"application/json","X-Forjados-Document-Key":key},method="POST")
    with build_opener(NoRedirect()).open(req,timeout=45) as res:
        raw=res.read(MAX_BYTES+1 if binary else 200000)
        if binary:
            if len(raw)<16 or len(raw)>MAX_BYTES:raise ValueError("size")
            return raw
        return json.loads(raw)

def process(key,job):
    ident={"id":job["id"],"lease":job["lease"]}
    digest=tx=None;state="failed";result={"issue":"file_unavailable"}
    try:
        data=call(key,{"action":"worker-file",**ident},True)
        digest=hashlib.sha256(data).hexdigest()
        try:
            text,method,pages,issue=extract(data,job["kind"])
            result,tx=analyze(text,job,method,pages)
            if issue:result["issue"]=issue
            state="failed" if result.get("issue") in ("unsupported","too_many_pages","unreadable") else "analyzed"
        except Exception:result={"issue":"parser_error"}
    except Exception:pass
    call(key,{"action":"worker-result",**ident,"state":state,"result":result,"contentHash":digest,"transactionHash":tx})
    print("document processing completed:",state,flush=True)

def main():
    key=KEY_FILE.read_text().strip()
    if not re.fullmatch(r"[a-f0-9]{64}",key):raise SystemExit("Invalid local document key")
    while True:
        try:
            response=call(key,{"action":"worker-claim"})
            if response.get("job"):process(key,response["job"])
            else:print("connected; review enabled:",bool(response.get("enabled")),flush=True)
        except HTTPError as e:print("cloud request status:",e.code,flush=True)
        except Exception:print("cloud request or processing unavailable",flush=True)
        time.sleep(60)

if __name__=="__main__":main()
