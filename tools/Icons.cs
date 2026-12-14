using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Collections.Generic;

class IconSet {
    static SolidBrush Ink(string hex){return new SolidBrush(ColorTranslator.FromHtml("#"+hex));}
    static void Shape(Graphics g,string hex,params int[] coords){
        var points=new Point[coords.Length/2];
        for(int i=0;i<points.Length;i++)points[i]=new Point(coords[i*2],coords[i*2+1]);
        using(var b=Ink(hex))g.FillPolygon(b,points);
    }
    static void Disc(Graphics g,string hex,int x,int y,int radius){
        using(var b=Ink(hex))g.FillEllipse(b,x-radius,y-radius,radius*2,radius*2);
    }
    static byte[] Render(int variant,int size){
        using(var bmp=new Bitmap(size*4,size*4))
        using(var g=Graphics.FromImage(bmp))
        using(var clip=new GraphicsPath()){
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.ScaleTransform(size*4f/108,size*4f/108);
            clip.AddArc(1,1,46,46,180,90);clip.AddArc(61,1,46,46,270,90);
            clip.AddArc(61,61,46,46,0,90);clip.AddArc(1,61,46,46,90,90);clip.CloseFigure();
            using(var b=Ink(new[]{"104B44","20394D","B94C26","FAE8BE"}[variant]))g.FillPath(b,clip);
            g.SetClip(clip);
            switch(variant){
            case 0:
                Disc(g,"FC935B",76,27,11);
                Shape(g,"97C8A5",39,82,73,39,100,82);
                Shape(g,"FFF6DD",9,82,46,19,84,82,63,82,46,53,29,82);
                break;
            case 1:
                using(var p=new Pen(ColorTranslator.FromHtml("#9DDACF"),4.5f)){
                    for(int k=0;k<3;k++){
                        float d=11*k;
                        g.DrawClosedCurve(p,new PointF[]{new PointF(11+d,66),new PointF(23+d,44),new PointF(57,12+d),new PointF(89-d,30+d/2),new PointF(91-d,59),new PointF(62,86-d),new PointF(29+d,90-d)},.62f,FillMode.Winding);
                    }
                }
                Disc(g,"FEAB61",56,51,7);break;
            case 2:
                Shape(g,"FFDBA5",13,76,45,24,51,36,26,76);
                Shape(g,"FFFAE5",32,76,68,16,97,76,76,76,65,49,47,76);
                Shape(g,"FFDBA5",6,85,56,85,68,95,19,95);break;
            case 3:
                Disc(g,"F4783D",54,37,22);
                Shape(g,"749885",-5,56,21,36,47,60,73,34,115,66,114,112,0,112);
                Shape(g,"14554C",-3,60,16,53,40,69,59,57,88,76,112,55,111,110,-4,110);
                using(var pen=new Pen(ColorTranslator.FromHtml("#FFEAC6"),6)){
                    pen.StartCap=LineCap.Round;pen.EndCap=LineCap.Round;
                    g.DrawBezier(pen,51,65,88,74,15,81,61,108);
                }break;
            }
            using(var scaled=new Bitmap(size,size))
            using(var s=Graphics.FromImage(scaled))
            using(var ms=new MemoryStream()){
                s.InterpolationMode=InterpolationMode.HighQualityBicubic;
                s.PixelOffsetMode=PixelOffsetMode.HighQuality;
                s.DrawImage(bmp,0,0,size,size);
                scaled.Save(ms,ImageFormat.Png);return ms.ToArray();
            }
        }
    }
    static void Main(){
        Directory.CreateDirectory("icons");
        for(int v=0;v<4;v++){
            string stem="icons/"+("ABCD"[v]);
            int[] sizes={16,24,32,48,64,128,256};
            var frames=new List<byte[]>();
            foreach(var px in sizes)frames.Add(Render(v,px));
            File.WriteAllBytes(stem+".png",frames[frames.Count-1]);
            if(v==0)File.WriteAllBytes("web/mountain.png",frames[4]);
            using(var w=new BinaryWriter(File.Create(stem+".ico"))){
                w.Write((ushort)0);w.Write((ushort)1);w.Write((ushort)sizes.Length);
                int offset=6+16*sizes.Length;
                for(int i=0;i<sizes.Length;i++){
                    w.Write((byte)sizes[i]);w.Write((byte)sizes[i]);w.Write((ushort)0);
                    w.Write((ushort)1);w.Write((ushort)32);w.Write(frames[i].Length);w.Write(offset);
                    offset+=frames[i].Length;
                }
                foreach(var f in frames)w.Write(f);
            }
        }
    }
}
