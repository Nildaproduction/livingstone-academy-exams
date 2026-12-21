import {build} from "esbuild";
import {cp,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const out=resolve(process.argv[2]||"../assets/smartboard-v1");
await mkdir(out,{recursive:true});
await build({entryPoints:["entry.js"],bundle:true,conditions:["production"],format:"esm",splitting:true,minify:true,target:["es2020","safari15.4"],outdir:out,chunkNames:"chunks/[name]-[hash]",assetNames:"assets/[name]-[hash]",loader:{".woff2":"file",".woff":"file",".ttf":"file",".svg":"dataurl",".png":"dataurl"},define:{"process.env.NODE_ENV":'"production"',"process.env.IS_PREACT":'"false"'},legalComments:"linked",logLevel:"warning"});
await cp("node_modules/@excalidraw/excalidraw/dist/prod/fonts",resolve(out,"fonts"),{recursive:true});
await writeFile(resolve(out,"VERSION.txt"),"Excalidraw 0.18.1 (MIT), React 18.3.1 (MIT). Built from pinned npm dependencies.\n");
