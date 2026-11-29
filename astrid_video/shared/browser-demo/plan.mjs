import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {assertLegacyBrowserDemoInput,compileModernBrowserDemo} from '../scene/browser-demo.mjs';

export const packRoot=fileURLToPath(new URL('../../../',import.meta.url));

export function checkoutCommit(cwd) {
 return execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
}

export async function loadDemo(directory,id) {
 const filename=resolve(directory,'definition.ts');
 if (!existsSync(filename)) throw Error(`Missing definition for demo ${id}`);
 const {default:definition}=await import(pathToFileURL(filename).href);
 if (definition.id!==id) throw Error(`Expected demo definition ID ${id}, found ${definition.id}`);
 if ('source' in definition) {
  assertLegacyBrowserDemoInput(definition);
  const source=definition.workspace.seed.registry?.assets[definition.source.id];
  if (!source?.file) throw Error(`Demo ${id} needs a file-backed asset with ID ${definition.source.id}`);
  if (definition.source.fps!==definition.workspace.seed.config.output?.fps) {
   throw Error(`Demo ${id} source clock must use the same frame rate as its Astrid timeline`);
  }
 }else compileModernBrowserDemo(definition,createRegistry(definition));
 if (definition.outputFile && !/^[a-z0-9][a-z0-9-]*\.mp4$/.test(definition.outputFile)) {
  throw Error(`Invalid demo output filename: ${definition.outputFile}`);
 }
 return definition;
}

export function createRegistry(definition) {
 const lanes=Object.keys(definition.lanes??{});
 return {
  panels:Object.keys(definition.panels),
  previews:['standard',...(definition.previews??[])],
  layouts:['dock','compact'],
  lanes,
  anchors:['panel','preview','player.media',...lanes.map(id=>`lane.${id}`)],
  actions:definition.actions??{}
 };
}
