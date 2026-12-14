import {blocks,size} from './bloques.js';

let pending, objectURL;
async function request(path,signal){
  const response=await fetch(path,{signal});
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
async function unpack(){
  if(typeof DecompressionStream==='function' && typeof ReadableStream==='function'){
    const controller=new AbortController();
    try{
      const output=new Uint8Array(size);
      await Promise.all(blocks.map(block=>readBlock(block,output,controller.signal)));
      return output.buffer;
    }catch(error){
      controller.abort();
      console.warn('Usando el GLB original',error);
    }
  }
  return (await request('./monolito-surcos.glb')).arrayBuffer();
}

// Both viewers share a single request, including while permissions are pending.
export function modelBytes(){
  if(!pending)pending=unpack().catch(error=>{pending=null;throw error});
  return pending;
}
export async function modelURL(){
  const bytes=await modelBytes();
  if(!objectURL)objectURL=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
  return objectURL;
}
