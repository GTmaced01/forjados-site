import { readEdition } from "../../lib/edition-read";
export async function GET() {
  const edition=await readEdition();
  return Response.json({edition},{status:edition?200:503,headers:{"Cache-Control":"no-store"}});
}
