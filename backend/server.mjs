import http from 'node:http';
const catalog = ['Santa Hunt','Santa Fetch','Santa Motion'].map(name=>({name,status:'pending_supplier_match',price:null,stock:null}));
const origin='https://rodrigolabray-lgtm.github.io';
const server=http.createServer((req,res)=>{
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':origin,'Vary':'Origin'};
 const send=(status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data));};
 if(req.method!=='GET')return send(405,{error:'method_not_allowed'});
 if(req.url==='/healthz')return send(200,{status:'ok',mode:'read_only',cjConfigured:Boolean(process.env.CJ_API_KEY)});
 if(req.url==='/api/catalog')return send(200,{products:catalog,checkoutEnabled:false});
 return send(404,{error:'not_found'});
});
server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
