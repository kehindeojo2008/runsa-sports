// Compatibility adapter: each document is stored in a single RLS-protected table.
export const collection=(db,name)=>({db,name});
export const doc=(db,name,id)=>({db,name,id});
export const orderBy=(field,dir='asc')=>({field,dir});
export const query=(ref,order)=>({...ref,order});
export const serverTimestamp=()=>new Date().toISOString();
function check(r){if(r.error) throw r.error; return r.data;}
function snap(row){return {id:row.id,data:()=>row.data,exists:()=>!!row};}
export async function getDocs(ref){
 let q=ref.db.from('content').select('*').eq('kind',ref.name);
 if(ref.published) q=q.eq('status','published');
 const rows=check(await q) || [];
 const docs=rows.map(snap);
 if(ref.order){const {field,dir}=ref.order; docs.sort((a,b)=>{
 const x=a.data()[field]??'',y=b.data()[field]??'';
 return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y)))*(dir==='desc'?-1:1);
 });}
 return {docs};
}
export async function getDoc(ref){
 let q=ref.db.from('content').select('*').eq('kind',ref.name).eq('id',ref.id); if(ref.published) q=q.eq('status','published');
 const row=check(await q.maybeSingle());
 return {id:ref.id,exists:()=>!!row,data:()=>row?.data};
}
export async function addDoc(ref,data){
 const row=check(await ref.db.from('content').insert({kind:ref.name,data}).select().single());
 return {id:row.id};
}
export async function updateDoc(ref,data){
 const old=await getDoc(ref); if(!old.exists()) throw Error('Item not found');
 check(await ref.db.from('content').update({data:{...old.data(),...data}}).eq('kind',ref.name).eq('id',ref.id).select().single());
}
export async function setDoc(ref,data){
 const old=await getDoc(ref);
 if(old.exists()) return updateDoc(ref,data);
 check(await ref.db.from('content').insert({kind:ref.name,id:ref.id,data}).select().single());
}
export async function deleteDoc(ref){
 check(await ref.db.from('content').delete().eq('kind',ref.name).eq('id',ref.id).select().single());
}
