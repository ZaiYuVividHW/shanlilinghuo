"""Build a signed offline development APK with the project's existing Android SDK."""
from pathlib import Path
import contextlib,os,zipfile,subprocess,shutil,hashlib,sys,tempfile
base=Path(__file__).resolve().parents[1]
jdk=Path(os.environ['JAVA_HOME'])/'bin'
sdk=Path(os.environ['ANDROID_HOME'])
bt=sdk/'build-tools/35.0.0'
platform=sdk/'platforms/android-35/android.jar'
key=Path.home()/'.android/debug.keystore'
(base/'check').mkdir(exist_ok=True)
src=base/'android'
def run(*args):
    result=subprocess.run(list(map(str,args)),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding='utf8',errors='replace')
    if result.stdout:print(result.stdout,flush=True)
    result.check_returncode()
    return result.stdout
with tempfile.TemporaryDirectory(prefix='yan-apk-') as tmp,contextlib.chdir(tmp):
    w=Path(tmp)
    shutil.copytree(src,w/'source')

    Path('classes').mkdir()
    Path('out').mkdir()
    java=[jdk/'java.exe','-Dfile.encoding=UTF-8']
    run(jdk/'javac.exe','-J-Duser.language=en','-encoding','UTF-8','-source','8','-target','8','-bootclasspath',str(platform)+os.pathsep+str(bt/'core-lambda-stubs.jar'),'-d','classes','source/MainActivity.java')
    run(*java,'-cp',bt/'lib/d8.jar','com.android.tools.r8.D8','--min-api','26','--lib',platform,'--output','out',*Path('classes').rglob('*.class'))
    shutil.copyfile(platform,'android.jar')
    run(bt/'aapt.exe','package','-f','-M','source/AndroidManifest.xml','-S','source/res','-I','android.jar','-F','app.zip')
    with zipfile.ZipFile('app.zip','a',compression=zipfile.ZIP_DEFLATED) as z:
        z.write('out/classes.dex','classes.dex')
        for folder in ['web','licenses']:
            for item in (base/folder).glob('*'):
                if item.is_file():z.write(item,'assets/'+folder+'/'+item.name)
        z.write(base/'京津冀.bjmap','assets/jingjinji.bjmap',compress_type=zipfile.ZIP_STORED)
    run(bt/'zipalign.exe','-f','4','app.zip','aligned.apk')
    sign=java+['-jar',bt/'lib/apksigner.jar']
    if not key.exists():
        key=base/'build/debug.keystore'
        key.parent.mkdir(exist_ok=True)
        if not key.exists():
            run(jdk/'keytool.exe','-genkeypair','-keystore',key,'-alias','androiddebugkey','-storepass','android','-keypass','android','-keyalg','RSA','-validity','10000','-dname','CN=Android Debug')
    run(*sign,'sign','--ks',key,'--ks-key-alias','androiddebugkey','--ks-pass','pass:android','--key-pass','pass:android','--out','signed.apk','aligned.apk')
    report=run(*sign,'verify','--verbose','--print-certs','signed.apk')
    report+=run(bt/'zipalign.exe','-c','4','signed.apk')
    info=run(bt/'aapt.exe','dump','badging','signed.apk')
    assert "versionCode='9'" in info and "versionName='0.7.1'" in info
    assert 'cn.zaiyu.yanshan' in info and 'android.permission.INTERNET' not in info
    with zipfile.ZipFile('signed.apk') as z:
        name='assets/jingjinji.bjmap'
        assert z.getinfo(name).compress_type==zipfile.ZIP_STORED
        with z.open(name) as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
        with (base/'京津冀.bjmap').open('rb') as f:assert sha==hashlib.file_digest(f,'sha256').hexdigest()
    dest=base/'YanShan.apk'
    shutil.copyfile('signed.apk',dest)
    with dest.open('rb') as f:apksha=hashlib.file_digest(f,'sha256').hexdigest()
    (base/'check/apk.txt').write_text(report+info+'\nMap SHA256 '+sha+'\nAPK SHA256 '+apksha+'\n',encoding='utf8')
    print(dest,dest.stat().st_size,apksha)


