"""Content-addressed reuse for locally captured App demo scenes."""
import fcntl
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from encode import write_receipt

PACK=Path(os.environ['ASTRID_PACK_CHECKOUT']).resolve() if os.environ.get('ASTRID_PACK_CHECKOUT') else Path(__file__).resolve().parents[4]
LAUNCHER=PACK/'astrid_video/shared/browser-demo/local.sh'


def digest_file(path):
    digest=hashlib.sha256()
    with Path(path).open('rb') as stream:
        while chunk:=stream.read(1024*1024):digest.update(chunk)
    return digest.hexdigest()


def commit(path):
    return subprocess.check_output(['git','rev-parse','HEAD'],cwd=path,text=True).strip()


def definition(directory):
    script="import {pathToFileURL} from 'node:url';const {default:d}=await import(pathToFileURL(process.argv[1]));process.stdout.write(JSON.stringify(d));"
    return json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',script,str(directory/'definition.ts')],text=True))


def capture_environment(app):
    bundled=(Path(app)/'vendor/astrid-browser').resolve()
    if not (bundled/'astrid').is_dir():raise ValueError('App demo cache requires the bundled Astrid browser source')
    for key in ('ASTRID_CHECKOUT','ASTRID_PUBLIC_CHECKOUT'):
        value=os.environ.get(key,'').strip()
        if value and Path(value).resolve()!=bundled:raise ValueError(f'{key} must select the App bundled Astrid browser source for cached capture')
    return {**os.environ,'ASTRID_CHECKOUT':str(bundled),'ASTRID_PUBLIC_CHECKOUT':str(bundled)}

def cache_identity(app,fixtures,demo):
    """Include authored fixture files, resolved workspace bytes and both commits."""
    app,fixtures=Path(app).resolve(),Path(fixtures).resolve()
    base_env=capture_environment(app)
    if subprocess.check_output(['git','status','--porcelain','--untracked-files=no'],cwd=app,text=True).strip():raise ValueError('App checkout has uncommitted changes; cache requires an exact App commit')
    if not demo or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-' for c in demo):raise ValueError('Invalid demo id')
    directory=fixtures/demo
    if not directory.is_dir() or not (directory/'definition.ts').is_file():raise ValueError(f'Missing demo fixture {demo}')
    spec=definition(directory)
    if spec.get('id')!=demo:raise ValueError('Demo id does not match definition')
    files={str(path.relative_to(directory)):digest_file(path) for path in sorted(directory.rglob('*')) if path.is_file()}
    assets={}
    workspace=spec.get('workspace',{})
    if 'seed' not in workspace:
        env={**base_env,'ASTRID_DEMO_FIXTURES':str(fixtures),'ASTRID_DEMO_INSPECT_WORKSPACE':'1'}
        with tempfile.TemporaryDirectory(prefix='astrid-inspect-') as output:
            app_lock=os.open(app,os.O_RDONLY)
            try:
                fcntl.flock(app_lock,fcntl.LOCK_EX)
                inspected=json.loads(subprocess.check_output([str(LAUNCHER),str(app),output,'inspect','--demo',demo],env=env,text=True))
            finally:os.close(app_lock)
        workspace=inspected['workspace']
        assets={item['id']:item['sha256'] for item in inspected['assets'] if item['sha256']}

    for name,asset in sorted(workspace['seed'].get('registry',{}).get('assets',{}).items()):
        if name in assets:continue
        file=asset.get('file')
        if not file:continue
        if not isinstance(file,str) or '?' in file or '#' in file:raise ValueError(f'Uncacheable asset {name}')
        if file.startswith('/'):
            base=app/'public';path=(base/file.lstrip('/')).resolve()
        elif file.startswith(f'./demos/{demo}/'):
            base=directory;path=(base/file[len(f'./demos/{demo}/'):]).resolve()
        else:
            base=directory;path=(base/file).resolve()
        if not path.is_relative_to(base.resolve()) or not path.is_file():raise ValueError(f'Unresolved asset file for {name}: {file}')
        assets[name]=digest_file(path)
    code={str(path.relative_to(PACK)):digest_file(path) for path in sorted((PACK/'astrid_video/shared').rglob('*')) if path.is_file() and '__pycache__' not in path.parts and path.suffix not in ('.pyc','.pyo')}
    for path in (PACK/'tests/packs/astrid_video/preview/encode.py',PACK/'tests/packs/astrid_video/preview/app_demo.py'):
        code[str(path.relative_to(PACK))]=digest_file(path)
    identity={'version':1,'demo':demo,'appCommit':commit(app),'packCommit':commit(PACK),
              'specSha256':hashlib.sha256(json.dumps(spec,sort_keys=True,separators=(',',':')).encode()).hexdigest(),
              'workspaceSha256':hashlib.sha256(json.dumps(workspace,sort_keys=True,separators=(',',':')).encode()).hexdigest(),
              'fixtureFiles':files,'assetFiles':assets,'packSources':code}
    key=hashlib.sha256(json.dumps(identity,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return key,identity,spec


def verify_cache(directory,key,identity):
    directory=Path(directory);receipt_path=directory/'full/receipt.json'
    manifest_path=directory/'cache-manifest.json'
    if not receipt_path.is_file() or not manifest_path.is_file():raise ValueError('Missing App demo cache receipt or manifest')
    receipt=json.loads(receipt_path.read_text());manifest=json.loads(manifest_path.read_text())
    if manifest.get('key')!=key or manifest.get('identity')!=identity:raise ValueError('App demo cache identity mismatch')
    if receipt.get('appCommit')!=identity['appCommit'] or receipt.get('packCommit')!=identity['packCommit']:raise ValueError('App demo cache commit mismatch')
    if digest_file(receipt_path)!=manifest.get('receiptSha256'):raise ValueError('App demo cache receipt mismatch')
    outputs=receipt.get('outputs',{}); movie=manifest.get('movie')
    if not isinstance(movie,str) or Path(movie).name!=movie or not movie.endswith('.mp4'):raise ValueError('Invalid App demo movie name')
    expected={'movie':'full/'+movie,'intermediate':'full/intermediate.mkv','storyboard':'full/storyboard.png','timing':'full/timing-summary.json','anchors':'full/anchors.json','ffprobe':'full/ffprobe.json','compiled':'full/compiled-project.json','smokeReceipt':'smoke/smoke-receipt.json'}
    for role in ('intermediate','storyboard','timing','anchors'):
        if outputs.get(role)!=Path(expected[role]).name:raise ValueError('App demo receipt outputs mismatch')
    artifacts=manifest.get('artifacts')
    if not isinstance(artifacts,dict) or set(artifacts)!=set(expected):raise ValueError('App demo cache sidecars are incomplete')
    for role,name in expected.items():
        item=artifacts[role]
        if not isinstance(item,dict) or item.get('name')!=name:raise ValueError(f'Invalid App demo cache sidecar: {role}')
        path=directory/name
        if not path.is_file() or digest_file(path)!=item.get('sha256'):raise ValueError(f'App demo cache sidecar mismatch: {path}')
    return receipt


def cover_timeout_eligible(directory):
    """Retry only the diagnosed pre-capture cover race, never a partial success."""
    directory=Path(directory);phases=[phase for phase in ('smoke','full') if (directory/phase/'preload-failure.json').is_file()]
    if len(phases)!=1:return False
    phase=phases[0];path=directory/phase/'preload-failure.json';failure=directory/phase/'capture-failure.json';diagnostics=directory/phase/'diagnostics.json'
    if not failure.is_file() or not diagnostics.is_file() or (directory/'smoke/smoke-receipt.json').exists() or (directory/'full/receipt.json').exists() or any(directory.rglob('*.mp4')):return False
    try:
        data=json.loads(path.read_text());result=json.loads(failure.read_text());diag=json.loads(diagnostics.read_text());observed=data['observed'];frame=data['frame'];active=data['activeVideos'];covers=data['covers'];nodes=data['nodes']
        if result!={'stage':'preload','reason':'readiness-timeout','message':f'Preload readiness failed at source frame {frame}'}:return False
        if any(diag.get(key) for key in ('failed','runtimeRequests','externalRequests','unsupportedCalls','frameEvents','policyViolations','redirects')):return False
        if any(not (line.startswith('WebSocket connection to ') or line.startswith('[vite] failed to connect to websocket.')) for line in diag.get('errors',[])):return False
        if data.get('ready') or not data.get('nonCoverReady') or data.get('coverOpacity')!='1' or len(covers)!=1 or covers[0].get('opacity')!='1':return False
        if observed['frame']!=frame or observed['lastFrameEvent']!=frame or observed['generation']!=observed['deliveredGeneration']:return False
        if len(active)!=1 or data['allVideoSources'].count(active[0]['src'])!=1:return False
        markers=[node for node in nodes if node.get('tag')=='SPAN']
        return len(markers)==1 and markers[0].get('src')==active[0]['src'] and markers[0].get('decoded')=='true' and markers[0].get('presented')==str(frame)
    except (KeyError,TypeError,ValueError,OSError):return False


def run_capture_with_cover_retry(app,work,frozen,demo,cache_root,env):
    """At most one clean retry for the narrow opaque-cover preload failure."""
    first=subprocess.run([str(LAUNCHER),str(app),str(work),'full','--demo',demo],env=env)
    if first.returncode==0:return work,None
    if not cover_timeout_eligible(work):raise subprocess.CalledProcessError(first.returncode,first.args)
    phase=next(phase for phase in ('smoke','full') if (work/phase/'preload-failure.json').is_file());details=json.loads((work/phase/'preload-failure.json').read_text());failure=json.loads((work/phase/'capture-failure.json').read_text())
    reason={'reason':'opaque first-frame cover during preload with matching player and decoded marker','firstAttempt':'failed','phase':phase,'sourceFrame':details['frame'],'error':failure['message']}
    shutil.rmtree(work);retry=Path(tempfile.mkdtemp(prefix='.capture-retry-',dir=cache_root))
    try:
        second=subprocess.run([str(LAUNCHER),str(app),str(retry),'full','--demo',demo],env=env)
        if second.returncode:raise subprocess.CalledProcessError(second.returncode,second.args)
        for relative in ('smoke/smoke-receipt.json','full/receipt.json'):
            path=retry/relative;receipt=json.loads(path.read_text());receipt['captureRetry']=reason;write_receipt(path,receipt)
        return retry,reason
    except BaseException:
        shutil.rmtree(retry)
        raise

def capture_cached(app,fixtures,demo,cache_root):
    app,fixtures,cache_root=Path(app).resolve(),Path(fixtures).resolve(),Path(cache_root).resolve()
    key,identity,spec=cache_identity(app,fixtures,demo);cache_root.mkdir(parents=True,exist_ok=True)
    lock=cache_root/(key+'.lock')
    with lock.open('a+b') as handle:
        fcntl.flock(handle,fcntl.LOCK_EX)
        dest=cache_root/key
        if dest.exists():return dest,verify_cache(dest,key,identity),True
        work=Path(tempfile.mkdtemp(prefix='.capture-',dir=cache_root))
        frozen=Path(tempfile.mkdtemp(prefix='.fixtures-',dir=cache_root))
        try:
            shutil.copytree(fixtures/demo,frozen/demo)
            if cache_identity(app,frozen,demo)[:2]!=(key,identity):raise ValueError('App demo inputs changed while staging')
            env={**capture_environment(app),'ASTRID_DEMO_FIXTURES':str(frozen),'ASTRID_DEMO_STEPPED_CLOCK':'1'}
            app_lock=os.open(app,os.O_RDONLY)
            try:
                fcntl.flock(app_lock,fcntl.LOCK_EX)
                work,_retry=run_capture_with_cover_retry(app,work,frozen,demo,cache_root,env)
            finally:os.close(app_lock)
            full=work/'full';receipt=json.loads((full/'receipt.json').read_text())
            name=spec.get('outputFile',demo+'.mp4')
            outputs={'movie':f'full/{name}',**{role:f'full/{filename}' for role,filename in receipt.get('outputs',{}).items()},'ffprobe':'full/ffprobe.json','compiled':'full/compiled-project.json','smokeReceipt':'smoke/smoke-receipt.json'}
            required={'movie','intermediate','storyboard','timing','anchors','ffprobe','compiled','smokeReceipt'}
            if not required<=outputs.keys():raise ValueError('App demo capture is missing required sidecars')
            artifacts={role:{'name':filename,'sha256':digest_file(work/filename)} for role,filename in outputs.items()}
            if cache_identity(app,fixtures,demo)[:2]!=(key,identity):raise ValueError('App demo inputs changed during capture')
            manifest={'key':key,'identity':identity,'movie':name,'receiptSha256':digest_file(full/'receipt.json'),'artifacts':artifacts}
            write_receipt(work/'cache-manifest.json',manifest)
            verify_cache(work,key,identity)
            work.rename(dest)
            return dest,receipt,False
        except BaseException:
            if work.exists():shutil.rmtree(work)
            raise
        finally:shutil.rmtree(frozen)
