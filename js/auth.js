export async function signInWithEmailAndPassword(auth,email,password) {
 const {data,error}=await auth.signInWithPassword({email,password}); if(error) throw error; return data;
}
export function onAuthStateChanged(auth,cb) {
 auth.getSession().then(({data})=>cb(data.session?.user || null));
 return auth.onAuthStateChange((_event,session)=>{setTimeout(()=>cb(session?.user || null),0)});
}
export async function signOut(auth){const {error}=await auth.signOut(); if(error) throw error;}
