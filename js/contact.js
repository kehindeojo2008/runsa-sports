import emailjs from 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/+esm';
import {EMAILJS_PUBLIC_KEY,EMAILJS_SERVICE_ID,EMAILJS_TEMPLATE_ID} from './config.js';
const form=document.getElementById('contact-form');
if(form){
 const msg=document.createElement('p');msg.setAttribute('role','status');form.append(msg);
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!EMAILJS_PUBLIC_KEY||!EMAILJS_SERVICE_ID||!EMAILJS_TEMPLATE_ID){msg.textContent='Contact form is not configured yet.';return;}
  const button=form.querySelector('button[type=submit]');button.disabled=true;msg.textContent='Sending…';
  try{await emailjs.sendForm(EMAILJS_SERVICE_ID,EMAILJS_TEMPLATE_ID,form,{publicKey:EMAILJS_PUBLIC_KEY});form.reset();msg.textContent='Message sent successfully.';}
  catch{msg.textContent='Could not send message. Please try again.';}finally{button.disabled=false;}
 });
}
