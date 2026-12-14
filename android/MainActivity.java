package cn.zaiyu.yanshan;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.location.*;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.Collections;

public final class MainActivity extends Activity implements LocationListener {
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    private final Handler ui=new Handler(Looper.getMainLooper());
    private WebView view;
    private AssetFileDescriptor fd;
    private FileInputStream stream;
    private FileChannel channel;
    private LocationManager loc;
    private ValueCallback<Uri[]> picker;
    private boolean foreground, tracking, waiting, permissionInFlight;
    private Location last;
    private long startTime;
    private byte[] pendingFile;
    private final Runnable timeout=()->{if(tracking){end();status("timeout");}};
    private final Runnable stale=()->{if(tracking && last!=null)fix(last,"stale");};

    private static WebResourceResponse reply(String type,byte[] bytes){
        return new WebResourceResponse(type,type.startsWith("text/")?"UTF-8":null,200,"OK",
            Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(bytes));
    }
    private static WebResourceResponse deny(){
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
    }
    private WebResourceResponse local(Uri uri){
        if(!uri.toString().startsWith(ORIGIN))return deny();
        String path=uri.getPath();
        try{
            if("/length".equals(path))return reply("text/plain",Long.toString(fd.getLength()).getBytes("UTF-8"));
            if("/region".equals(path)){
                long at=Long.parseLong(uri.getQueryParameter("at"));
                int len=Integer.parseInt(uri.getQueryParameter("size"));
                if(at<0||len<=0||len>4000000||at>fd.getLength()-len)return deny();
                long started=System.nanoTime();ByteBuffer buf=ByteBuffer.allocate(len);
                while(buf.hasRemaining()){
                    if(channel.read(buf,fd.getStartOffset()+at+buf.position())<=0)return deny();
                }
                java.util.Map<String,String> headers=new java.util.HashMap<>();
                headers.put("Cache-Control","no-store");
                headers.put("X-Yan-Read",Double.toString((System.nanoTime()-started)/1000000.0));
                return new WebResourceResponse("application/octet-stream",null,200,"OK",headers,new ByteArrayInputStream(buf.array()));
            }
            if("/mountain.png".equals(path))return new WebResourceResponse("image/png",null,getAssets().open("web/mountain.png"));
            if(path==null||!path.matches("/[a-zA-Z0-9_-]+[.](js|html|css)"))return deny();
            String mime=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html";
            return new WebResourceResponse(mime,"UTF-8",200,"OK",Collections.singletonMap("Cache-Control","no-store"),getAssets().open("web"+path));
        }catch(Exception ex){return deny();}
    }

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(19,66,58));
        getWindow().setNavigationBarColor(Color.rgb(19,66,58));
        loc=(LocationManager)getSystemService(LOCATION_SERVICE);
        try{
            fd=getAssets().openFd("jingjinji.bjmap");
            stream=new FileInputStream(fd.getFileDescriptor());
            channel=stream.getChannel();
        }catch(IOException ex){
            Toast.makeText(this,"离线地图无法打开，请重新安装完整 APK",Toast.LENGTH_LONG).show();finish();return;
        }
        view=new WebView(this);
        setContentView(view);
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setGeolocationEnabled(false);
        settings.setTextZoom(100);
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){return local(r.getUrl());}
            @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail d){
                Toast.makeText(MainActivity.this,"地图渲染被系统中断，请重新打开",Toast.LENGTH_LONG).show();
                finish();return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams p){
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                Intent select=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try{startActivityForResult(select,21);}
                catch(Exception e){picker=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        view.addJavascriptInterface(new Bridge(),"YanGPS");
        view.loadUrl(ORIGIN+"index.html");
    }
    @Override protected void onActivityResult(int req,int result,Intent intent){
        super.onActivityResult(req,result,intent);
        if(req==22){
            byte[] data=pendingFile;pendingFile=null;
            Uri u=result==RESULT_OK&&intent!=null?intent.getData():null;
            if(data!=null&&u!=null&&"content".equals(u.getScheme()))new Thread(()->{
                try(OutputStream output=getContentResolver().openOutputStream(u,"wt")){
                    output.write(data);
                }catch(Exception ex){ui.post(()->Toast.makeText(this,"保存失败",Toast.LENGTH_SHORT).show());}
            }).start();
            return;
        }
        if(req==21&&picker!=null){
            Uri u=result==RESULT_OK&&intent!=null?intent.getData():null;
            picker.onReceiveValue(u!=null&&"content".equals(u.getScheme())?new Uri[]{u}:null);
            picker=null;
        }
    }
    public final class Bridge {
        @JavascriptInterface public void saveReport(boolean png,String text){
            if(text==null||text.length()>(png?24000000:2000000))return;
            final byte[] data;
            try{data=png?android.util.Base64.decode(text,android.util.Base64.DEFAULT):text.getBytes("UTF-8");}
            catch(Exception ex){return;}
            ui.post(()->{
                if(!foreground||pendingFile!=null)return;
                pendingFile=data;
                Intent pick=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(png?"image/png":"application/json").putExtra(Intent.EXTRA_TITLE,"YanShan-"+System.currentTimeMillis()+(png?".png":".json"));
                try{startActivityForResult(pick,22);}
                catch(Exception ex){pendingFile=null;Toast.makeText(MainActivity.this,"无法打开保存窗口",Toast.LENGTH_SHORT).show();}
            });
        }
        @JavascriptInterface public void start(){ui.post(()->{if(foreground)begin();});}
        @JavascriptInterface public void stop(){ui.post(()->{if(!permissionInFlight)end();});}
    }
    private void send(String object){
        if(view!=null&&foreground)view.evaluateJavascript("window.gpsUpdate && window.gpsUpdate("+object+")",null);
    }
    private void status(String state){send("{status:'"+state+"'}");}
    private void fix(Location p,String state){
        long age=Math.max(0,(SystemClock.elapsedRealtimeNanos()-p.getElapsedRealtimeNanos())/1000000L);
        send("{status:'"+state+"',lon:"+p.getLongitude()+",lat:"+p.getLatitude()+",accuracyM:"+p.getAccuracy()+",ageMs:"+age+"}");
    }
    private boolean allowed(){return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
    private void begin(){
        if(!foreground||tracking||permissionInFlight)return;
        if(!allowed()){
            permissionInFlight=true;
            requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},11);
            return;
        }
        try{
            if(!loc.isProviderEnabled(LocationManager.GPS_PROVIDER)){status("disabled");return;}
            startTime=SystemClock.elapsedRealtimeNanos();
            loc.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000L,0f,this,Looper.getMainLooper());
            tracking=true;
            ui.postDelayed(timeout,120000);
        }catch(Exception ex){end();status("error");}
    }
    private void end(){
        if(tracking){try{loc.removeUpdates(this);}catch(Exception ignored){}}
        tracking=false;last=null;ui.removeCallbacks(timeout);ui.removeCallbacks(stale);
    }
    @Override public void onRequestPermissionsResult(int request,String[] perms,int[] grants){
        super.onRequestPermissionsResult(request,perms,grants);
        if(request==11){permissionInFlight=false;waiting=true;if(foreground)resumeRequest();}
    }
    private void resumeRequest(){
        waiting=false;
        if(view!=null)view.evaluateJavascript("window.yanPermission && window.yanPermission("+allowed()+")",null);
    }
    @Override public void onLocationChanged(Location p){
        if(!tracking||!foreground||!p.hasAccuracy()||p.getElapsedRealtimeNanos()<startTime)return;
        last=p;fix(p,"fix");ui.removeCallbacks(timeout);ui.removeCallbacks(stale);ui.postDelayed(stale,15000);
    }
    @Override public void onProviderDisabled(String provider){if(tracking){end();status("disabled");}}
    @Override public void onProviderEnabled(String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
    @Override protected void onPause(){
        foreground=false;end();
        if(view!=null){view.evaluateJavascript("window.yanPause && window.yanPause()",null);view.onPause();}
        super.onPause();
    }
    @Override protected void onResume(){
        super.onResume();foreground=true;
        if(view!=null){view.onResume();if(waiting)resumeRequest();}
    }
    @Override protected void onDestroy(){
        end();ui.removeCallbacksAndMessages(null);
        if(picker!=null)picker.onReceiveValue(null);
        if(view!=null){view.removeJavascriptInterface("YanGPS");view.destroy();view=null;}
        try{if(stream!=null)stream.close();if(fd!=null)fd.close();}catch(IOException ignored){}
        super.onDestroy();
    }
    @Override public void onBackPressed(){
        if(view==null){finish();return;}
        view.evaluateJavascript("!!(window.yanBack && window.yanBack())",answer->{if(!"true".equals(answer))finish();});
    }
}
