// Só para dev.html (módulos soltos, sem esbuild): entrega o supabase-js de node_modules. No index.html o esbuild já embute a biblioteca.
const code = await (await fetch(new URL('../node_modules/@supabase/supabase-js/dist/umd/supabase.js', import.meta.url))).text();
export const { createClient } = new Function(`${code}\nreturn supabase;`)();
