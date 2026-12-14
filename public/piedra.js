import {blocks,size} from './bloques.js';

let pending, objectURL, parts;
async function request(path,signal){
  const response=await fetch(path,{signal,priority:'low'});
  if(!response.ok)throw new Error('Error al descargar el monolito ('+response.status+')');
  return response;
}
async function readBlock(block,output,signal){
  const response=await request('./bloques/'+block.name,signal);
  const stream=block.gzip ? response.body.pipeThrough(new DecompressionStream('gzip')) : response.body;
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
  if(bytes.length!==block.size)throw new Error('Bloque incompleto');
  const dest=output.subarray(block.offset,block.offset+block.size);
  dest.set(bytes);
  // Undo the byte transpose from tools/pack.py. Integers and images are
  // copied verbatim. Float components never pass through numeric conversion.
  for(const [offset,length,width] of block.fields){
    let src=offset;
    for(let lane=0;lane<width;lane++){
      for(let i=offset+lane;i<offset+length;i+=width)dest[i]=bytes[src++];
    }
  }
}
// Fetch the textures and crown first. Load lower bands in the order in
// which they clear the floor. The full buffer remains shared with Objeto.
function begin(){
  const output=new Uint8Array(size);
  let fallback;
  function original(){
    if(!fallback)fallback=request('./monolito-surcos.glb').then(r=>r.arrayBuffer());
    return fallback;
  }
  parts=[];
  if(typeof DecompressionStream!=='function' || typeof ReadableStream!=='function'){
    parts=blocks.map(original);
    return original();
  }
  let batch=Promise.resolve(output.buffer);
  for(const group of [[3,5,6],[2],[1],[0,4]]){
    batch=batch.then(async buffer=>{
      if(fallback)return fallback;
      const controller=new AbortController();
      try{
        await Promise.all(group.map(i=>readBlock(blocks[i],output,controller.signal)));
        return buffer;
      }catch(error){
        controller.abort();
        console.warn('Usando el GLB original',error);
        return original();
      }
    });
    for(const index of group)parts[index]=batch;
  }
  return batch;
}

export function modelBytes(){
  if(!pending)pending=begin().catch(error=>{pending=null;throw error});
  return pending;
}
export async function modelView(offset,length){
  if(!pending)modelBytes().catch(()=>{});
  const index=blocks.findIndex(b=>b.offset<=offset && offset+length<=b.offset+b.size);
  if(index===-1)throw new Error('Vista de geometría fuera del bloque');
  const buffer=await parts[index];
  return buffer.slice(offset,offset+length);
}
export async function modelURL(){
  const bytes=await modelBytes();
  if(!objectURL)objectURL=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
  return objectURL;
}
