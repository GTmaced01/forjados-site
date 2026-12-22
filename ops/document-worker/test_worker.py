import unittest
from worker import analyze, amount_from, contains_full

class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.job={"kind":"comprovante","name":"João Silva","recipient":"Igreja Sal da Terra","amount":17990,"amountBasis":"receipt_history","submittedAt":"2027-01-10T15:00:00Z"}
    def test_third_party(self):
        result,_=analyze("Comprovante Pix\nPagador: Maria da Silva\nRecebedor: Igreja Sal da Terra\nValor pago: R$ 179,90\nData: 10/01/2027 11:30\nTransferência realizada com sucesso",self.job,"text",1)
        self.assertEqual(result["payerCheck"],"different")
        self.assertEqual(result["recipientCheck"],"match")
        self.assertEqual(result["amountCheck"],"match")
        self.assertEqual(result["dateCheck"],"match")
        self.assertEqual(result["transactionStatus"],"completed")
    def test_scheduled_and_wrong_value(self):
        result,_=analyze("Comprovante de agendamento\nDe: João Silva\nPara: Outra Pessoa\nValor: R$ 89,90\nData: 11/01/2027 09:00",self.job,"ocr",1)
        self.assertEqual(result["transactionStatus"],"scheduled")
        self.assertEqual(result["amountCheck"],"different")
        self.assertEqual(result["recipientCheck"],"different")
        self.assertEqual(result["dateCheck"],"different")
    def test_ambiguous_amount_and_absent_labels(self):
        result,_=analyze("Comprovante\nValor R$ 179,90\nValor total R$ 190,90\nIgreja Sal da Terra\nBanco Exemplo",self.job,"ocr",1)
        self.assertEqual(result["amountCheck"],"not_found")
        self.assertEqual(result["recipientCheck"],"not_found")
        self.assertEqual(result["transactionStatus"],"unknown")
    def test_authorization(self):
        result,_=analyze("Autorização de João Silva, assinatura do responsável",{"kind":"autorizacao","name":"João Silva"},"ocr",1)
        self.assertEqual(result["nameCheck"],"match")
        self.assertNotIn("signatureCheck",result)
    def test_full_name(self):
        self.assertEqual(contains_full("Maria João Silvana","João Silva"),"not_found")
        self.assertEqual(contains_full("Nome: JOÃO SILVA","João Silva"),"match")
    def test_large_amount(self):
        self.assertEqual(amount_from(["Valor pago: R$ 1.234,56"]),123456)
    def test_possible_duplicate(self):
        text="Comprovante Pix\nID da transação: E12345678"+"A"*23+"\nValor: R$ 179,90"
        _,tx=analyze(text,self.job,"text",1)
        self.assertIsNotNone(tx)
        self.assertEqual(len(tx),64)

if __name__=="__main__":unittest.main()
