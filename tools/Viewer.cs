// .NET Framework 4.x. Read-only loopback origin, no URL-to-file path mapping.
using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Diagnostics;
using System.Windows.Forms;
using System.Collections.Generic;

static class Viewer {
    static readonly string root=AppDomain.CurrentDomain.BaseDirectory;
    static readonly string pack=Path.Combine(root,"京津冀.bjmap");
    static readonly string token=Guid.NewGuid().ToString("N");
    static string origin;
    static long last=DateTime.UtcNow.Ticks;
    static readonly Dictionary<string,byte[]> assets=new Dictionary<string,byte[]>();
    static void Reply(Stream output,string code,string mime,byte[] data,string elapsed=null) {
        byte[] header=Encoding.ASCII.GetBytes("HTTP/1.1 "+code+"\r\nContent-Type: "+mime+
          "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n"+
          (elapsed==null?"":"X-Yan-Read: "+elapsed+"\r\n")+
          "Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src blob: 'self'; img-src data: blob: 'self'; style-src 'unsafe-inline' 'self'; frame-ancestors 'none'; object-src 'none'\r\nContent-Length: "+data.Length+"\r\n\r\n");
        output.Write(header,0,header.Length);
        output.Write(data,0,data.Length);
    }
    static void Handle(object client) {
        using(var c=(TcpClient)client)try {
            c.ReceiveTimeout=3500;c.SendTimeout=5000;
            using(var stream=c.GetStream())
            using(var reader=new StreamReader(stream,Encoding.ASCII,false,2048,true)){
                var first=reader.ReadLine();
                if(first==null||first.Length>900||!first.StartsWith("GET /"+token+"/",StringComparison.Ordinal))return;
                var dest=first.Split(' ')[1].Substring(token.Length+2);
                bool host=false;
                for(int i=0;i<75;i++){
                    var s=reader.ReadLine();
                    if(String.IsNullOrEmpty(s))break;
                    if(s.Equals("Host: "+origin,StringComparison.OrdinalIgnoreCase))host=true;
                    if(s.StartsWith("Origin:",StringComparison.OrdinalIgnoreCase)&&s!="Origin: http://"+origin)return;
                }
                if(!host)return;
                if(dest=="")dest="index.html";
                string mime="application/octet-stream";
                byte[] body=null;Stopwatch clock=null;
                if(assets.TryGetValue(dest,out body)){
                    mime=(dest.EndsWith(".html")?"text/html":dest.EndsWith(".css")?"text/css":"application/javascript")+"; charset=utf-8";
                    if(dest=="mountain.png")mime="image/png";
                }else if(dest=="tick"||dest=="length"){
                    mime="text/plain";
                    body=Encoding.ASCII.GetBytes(dest=="tick"?"1":new FileInfo(pack).Length.ToString());
                }else if(dest.StartsWith("region?at=")){
                    string[] parts=dest.Split('=','&');
                    int count;long offset;
                    if(parts.Length!=4||!long.TryParse(parts[1],out offset)||!int.TryParse(parts[3],out count)||offset<0||count<1||count>4000000)return;
                    clock=Stopwatch.StartNew();using(var f=File.OpenRead(pack)){
                        if(offset>f.Length-count)return;
                        f.Position=offset;
                        body=new byte[count];
                        for(int i=0;i<count;){
                            var n=f.Read(body,i,count-i);if(n==0)return;i+=n;
                        }
                    }
                }else{Reply(stream,"404 Not Found","text/plain",new byte[0]);return;}
                Interlocked.Exchange(ref last,DateTime.UtcNow.Ticks);
                Reply(stream,"200 OK",mime,body,clock==null?null:clock.Elapsed.TotalMilliseconds.ToString("F3",System.Globalization.CultureInfo.InvariantCulture));
            }
        } catch(IOException){} catch(SocketException){} catch(ArgumentException){} catch(UnauthorizedAccessException){}
    }
    [STAThread]
    static void Main(string[] args) {
        try {
            foreach(string item in new[]{"index.html","maplibre-gl.js","maplibre-gl.css","style.css","layers.js","pack.js","atlas.js","tunnels.js","compare.js","bench.js","edges.js","lab.js","app.js","location.js"})
                assets.Add(item,File.ReadAllBytes(Path.Combine(root,"web",item)));
            assets.Add("mountain.png",File.ReadAllBytes(Path.Combine(root,"web","mountain.png")));
            if(!File.Exists(pack)){Process.Start(new Uri(Path.Combine(root,"web","index.html")).AbsoluteUri);return;}
            var server=new TcpListener(IPAddress.Loopback,18976);
            try{server.Start();}catch(SocketException){server=new TcpListener(IPAddress.Loopback,0);server.Start();}
            origin="127.0.0.1:"+((IPEndPoint)server.LocalEndpoint).Port;
            var url="http://"+origin+"/"+token+"/";
            if(args.Length==1&&args[0]=="--check"){Console.WriteLine(url);Console.Out.Flush();}
            else {

                string edge=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Microsoft\Edge\Application\msedge.exe");
                if(File.Exists(edge))Process.Start(edge,"--app="+url+" --window-size=1320,880");
                else Process.Start(url);
            }
            var deadline=new System.Threading.Timer(delegate{
                if(DateTime.UtcNow.Ticks-Interlocked.Read(ref last)>TimeSpan.FromSeconds(155).Ticks)server.Stop();
            },null,30000,30000);
            try{while(true)ThreadPool.QueueUserWorkItem(Handle,server.AcceptTcpClient());}
            catch(SocketException){}catch(ObjectDisposedException){}
            deadline.Dispose();
        } catch(Exception ex) { MessageBox.Show(ex.Message,"山里灵活 0.7.1 · 打开失败"); }
    }
}
