import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
export const db = createClient(SUPABASE_URL || 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY || 'not-configured');
export const auth = db.auth;
// Convert browser-supported images to WebP; otherwise preserve the original file.
export async function compressImage(file, maxWidth = 1600, quality = 0.82) {
  const original = () => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('Could not read ' + file.name));
    reader.readAsDataURL(file);
  });
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxWidth / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Image conversion unavailable');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/webp', quality);
    if (result.startsWith('data:image/webp;base64,')) return result;
  } catch (error) {
    // Some image formats cannot be decoded by this browser.
  } finally { URL.revokeObjectURL(url); }
  return await original();
}
