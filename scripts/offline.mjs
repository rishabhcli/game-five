// Optional single-file build for drafting away from a network. Run from the repository root.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild');
const read = f => readFile(f,'utf8');
const output = resolve(process.argv[2] ?? 'Game Five.html');
if (!output.endsWith('.html') || output.startsWith(resolve('web')+'/')) throw Error('Choose a new .html file outside web/');
const assets = {};
for (const name of ['games','backtest','ban-check']) assets[name] = JSON.parse(await read('web/data/'+name+'.json'));
const js = await build({entryPoints:['web/app.js'],bundle:true,platform:'browser',format:'iife',target:'es2022',
  write:false,minify:true,charset:'utf8',legalComments:'inline',define:{'globalThis.GAME_FIVE_EMBEDDED':'embeddedDrafts'},
  banner:{js:'const embeddedDrafts='+JSON.stringify(assets).replaceAll('<','\\u003c')+';'}});
let css = await read('web/style.css');
for (const [,path] of css.matchAll(/url\((fonts\/[\w-]+\.woff2)\)/g)) {
  css=css.replace('url('+path+')','url(data:font/woff2;base64,'+(await readFile('web/'+path)).toString('base64')+')');
}
if (css.includes('url(fonts/')) throw Error('Unpacked font');
const notice=await read('LICENSE')+'\n'+await read('web/fonts/LICENSE.txt');
const html=(await read('web/index.html'))
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('</footer>',()=>'<details><summary>Code and font licenses</summary><pre style="white-space:pre-wrap">'+notice.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre></details></footer>')
  .replace('<script type="module" src="app.js"></script>',()=>'<script>'+js.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>');
if (!html.includes('const embeddedDrafts=') || /<script[^>]*\bsrc=|href="style\.css"/.test(html)) throw Error('Incomplete output');
await writeFile(output,html,{flag:'wx'});
console.log(output, Buffer.byteLength(html),'bytes');
