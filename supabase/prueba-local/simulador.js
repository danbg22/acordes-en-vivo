// Simulador mínimo de Supabase: /auth/v1 (registro anónimo + renovación) y /rest/v1 -> PostgREST
const http=require('http'),jwt=require('jsonwebtoken'),{Client}=require('pg'),crypto=require('crypto');
const SECRET='secreto-de-prueba-de-al-menos-32-caracteres!!',KEY='sb_publishable_prueba';
const db=new Client({user:'postgres',password:'pg',host:'localhost',database:'postgres'});db.connect();
const rts=new Map();
const tok=uid=>{const rt=crypto.randomUUID();rts.set(rt,uid);return {access_token:jwt.sign({sub:uid,role:'authenticated',is_anonymous:true},SECRET,{expiresIn:3600}),refresh_token:rt,expires_in:3600,user:{id:uid}};};
http.createServer(async(req,res)=>{const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PATCH,DELETE,OPTIONS'};
  if(req.method==='OPTIONS'){res.writeHead(204,cors);return res.end();}
  let body='';for await(const c of req)body+=c;
  if(req.headers.apikey!==KEY){res.writeHead(401,cors);return res.end('{"message":"no apikey"}');}
  if(req.url==='/auth/v1/signup'){const uid=crypto.randomUUID();await db.query('insert into auth.users(id) values($1)',[uid]);res.writeHead(200,{...cors,'Content-Type':'application/json'});return res.end(JSON.stringify(tok(uid)));}
  if(req.url.startsWith('/auth/v1/token')){const uid=rts.get(JSON.parse(body).refresh_token);if(!uid){res.writeHead(400,cors);return res.end('{"msg":"bad rt"}');}res.writeHead(200,{...cors,'Content-Type':'application/json'});return res.end(JSON.stringify(tok(uid)));}
  if(req.url.startsWith('/rest/v1/')){const h={'Content-Type':req.headers['content-type']||'application/json'};if(req.headers.prefer)h.Prefer=req.headers.prefer;if(req.headers.authorization)h.Authorization=req.headers.authorization;
    const r=await fetch('http://localhost:3010/'+req.url.slice(9),{method:req.method,headers:h,body:['GET','HEAD'].includes(req.method)?undefined:body});
    res.writeHead(r.status,{...cors,'Content-Type':r.headers.get('content-type')||'application/json'});return res.end(await r.text());}
  res.writeHead(404,cors);res.end();}).listen(8001,()=>console.log('mock on 8001'));
