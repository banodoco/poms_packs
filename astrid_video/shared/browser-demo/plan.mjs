import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {assertLegacyBrowserDemoInput,compileModernBrowserDemo} from '../scene/browser-demo.mjs';

export const packRoot=fileURLToPath(new URL('../../../',import.meta.url));

export function checkoutCommit(cwd) {
 return execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
}

/** Read the App's exported literal contract before browser startup. An unknown
 * representation fails closed; it must not silently bypass a version gate. */
export function assertAppContract(app,commit=checkoutCommit(app)) {
 const fail=()=>{throw Error(`Unsupported App demo contract at ${commit}; requires App e895952e7e2b1b90701d8d50096c4bbc2ea474b8`);};
 let source,ts;try{source=readFileSync(resolve(app,'src/app/demo/index.tsx'),'utf8');ts=createRequire(resolve(app,'package.json'))('typescript');}catch{fail();}
 const file=ts.createSourceFile('index.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let literal;
 for(const statement of file.statements){
  if(!ts.isVariableStatement(statement)||!statement.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))continue;
  for(const declaration of statement.declarationList.declarations){
   if(!ts.isIdentifier(declaration.name)||declaration.name.text!=='contract')continue;
   let value=declaration.initializer;while(value&&ts.isAsExpression(value))value=value.expression;
   if(value&&ts.isObjectLiteralExpression(value))literal=value;
  }
 }
 if(!literal)fail();
 const get=name=>literal.properties.find(property=>ts.isPropertyAssignment(property)&&property.name.getText(file)===name)?.initializer;
 const version=get('version'),methods=get('methods'),required=['ready','setView','applyPatch','play','pause','seek','selectClip','focus','currentTime'];
 if(!version||!ts.isNumericLiteral(version)||Number(version.text)!==1||!methods||!ts.isArrayLiteralExpression(methods))fail();
 const values=methods.elements.map(element=>ts.isStringLiteral(element)?element.text:null);
 if(!required.every(method=>values.includes(method)))fail();
 return {version:1,methods:values};
}

/** Modern receipts require the explicitly opted-in App patch audit. */
export function assertAppPatchAudit(app,commit=checkoutCommit(app)) {
 const fail=()=>{throw Error(`App ${commit} lacks demo patch-audit capability; modern capture requires App 1d4e0fc5a2ae2a02630b15bca131a30663cf44fd or a later compatible merge`);};
 let source,ts;try{source=readFileSync(resolve(app,'src/app/demo/AstridDemoSurface.tsx'),'utf8');ts=createRequire(resolve(app,'package.json'))('typescript');}catch{fail();}
 const file=ts.createSourceFile('AstridDemoSurface.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const member=(name,key)=>file.statements.some(node=>ts.isInterfaceDeclaration(node)&&node.name.text===name&&node.members.some(m=>m.name&&m.name.getText(file)===key));
 if(!member('AstridDemoSurfaceProps','patchAudit')||!member('DemoController','readPatchAudit'))fail();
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
