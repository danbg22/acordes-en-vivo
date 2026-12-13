importScripts('core.js');

self.onmessage=async ({data:{id,action,args}})=>{
  try{
    const progress=(value,label)=>self.postMessage({id,progress:[value,label]});
    const result=action==='smooth'?repeatSmooth(...args):await analyze(args[0],args[1],progress,args[2]);
    self.postMessage({id,result});
  }catch(error){self.postMessage({id,error:error.message});}
};
