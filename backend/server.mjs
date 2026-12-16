import http from 'node:http';
const catalog = ['Santa Hunt','Santa Fetch','Santa Motion'].map(name=>({name,status:'pending_supplier_match',price:null,stock:null}));
const origin='https://rodrigolabray-lgtm.github.io';
let cjStatus='checking';
async function verifyCJ(){
 if(!process.env.CJ_API_KEY){cjStatus='missing_key';return;}
 try {
 const response=await fetch('https://developers.cjdropshipping.com/api2.0/v1/authentication/getAccessToken',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({apiKey:process.env.CJ_API_KEY}),redirect:'error',signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 cjStatus=response.ok&&data.code===200&&data.result===true&&typeof data.data?.accessToken==='string'&&data.data.accessToken.length>0?'authenticated':'rejected';
 console.log('CJ authentication status:',cjStatus);
 } catch {cjStatus='unavailable';console.log('CJ authentication unavailable');}
}
void verifyCJ();
const server=http.createServer((req,res)=>{
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':origin,'Vary':'Origin'};
 const send=(status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data));};
 if(req.method!=='GET')return send(405,{error:'method_not_allowed'});
 if(req.url==='/healthz')return send(200,{status:'ok',mode:'read_only',cjConfigured:Boolean(process.env.CJ_API_KEY),cjStatus});
 if(req.url==='/api/catalog')return send(200,{products:catalog,checkoutEnabled:false});
 return send(404,{error:'not_found'});
});
server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
