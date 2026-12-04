const iterations=600000;
const format='mijn-herstel-versleuteld';
const encoder=new TextEncoder();
const encode=bytes=>{
  const chunks=[];
  for(let offset=0;offset<bytes.length;offset+=8192){
    chunks.push(String.fromCharCode(...bytes.subarray(offset,offset+8192)));
  }
  return btoa(chunks.join(''));
};
const decode=encoded=>Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
export const isEncryptedBackup=data=>data?.format===format;
const associatedData=encoder.encode(format+':1');
async function deriveKey(password,salt){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptBackup(data,password){
  if(password.length<12)throw new Error('Kies een wachtwoordzin van minstens 12 tekens.');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await deriveKey(password,salt);
  const bytes=encoder.encode(JSON.stringify(data));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:associatedData},key,bytes);
  return {format,version:1,salt:encode(salt),iv:encode(iv),data:encode(new Uint8Array(ciphertext))};
}
export async function decryptBackup(data,password){
  if(!isEncryptedBackup(data)||data.version!==1)throw new Error('Dit back-upformaat wordt niet ondersteund.');
  try{
    const salt=decode(data.salt);
    const iv=decode(data.iv);
    if(salt.length!==16||iv.length!==12)throw new Error('Verkeerd formaat');
    const key=await deriveKey(password,salt);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:associatedData},key,decode(data.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }catch{
    throw new Error('Openen mislukt. Controleer het wachtwoord of probeer een andere back-up.');
  }
}
