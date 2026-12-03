package com.yieldengine.utils;
import com.yieldengine.i18n.Messages;
import org.springframework.web.multipart.MultipartFile;
import javax.imageio.*;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.awt.*;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.*;
import java.util.Iterator;
import java.util.Locale;

/** Decode and re-encode raster data. No original files, scripts or EXIF are published. */
public final class ProfileImageProcessor {
    public static final long MAX_BYTES=8L*1024*1024;
    private ProfileImageProcessor() { }
    public record Image(byte[] bytes,int width,int height) { }
    public static Image normalize(MultipartFile file,String kind) {
        if (file==null || file.isEmpty() || file.getSize()>MAX_BYTES)
            throw new IllegalArgumentException(Messages.get("social_profile.image_size"));
        int targetWidth="AVATAR".equals(kind)?512:1600;
        int targetHeight="AVATAR".equals(kind)?512:600;
        try (var stream=new MemoryCacheImageInputStream(file.getInputStream())) {
            Iterator<ImageReader> readers=ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw invalidImage();
            ImageReader reader=readers.next();
            try {
                String format=reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!format.equals("jpeg") && !format.equals("jpg") && !format.equals("png")) throw invalidImage();
                int orientation=format.equals("png")?1:jpegOrientation(stream);
                reader.setInput(stream,true,true);
                int width=reader.getWidth(0),height=reader.getHeight(0);
                if (width<1 || height<1 || width>12000 || height>12000 || (long)width*height>20_000_000)
                    throw new IllegalArgumentException(Messages.get("social_profile.image_dimensions"));
                var param=reader.getDefaultReadParam();
                int displayWidth=orientation>=5?height:width,displayHeight=orientation>=5?width:height;
                int sample=Math.max(1,Math.min(displayWidth/targetWidth,displayHeight/targetHeight));
                param.setSourceSubsampling(sample,sample,0,0);
                BufferedImage input=reader.read(0,param);
                if (input==null) throw invalidImage();
                BufferedImage output=new BufferedImage(targetWidth,targetHeight,BufferedImage.TYPE_INT_RGB);
                Graphics2D graphics=output.createGraphics();
                try {
                    graphics.setColor(Color.WHITE);graphics.fillRect(0,0,targetWidth,targetHeight);
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                    int orientedWidth=orientation>=5?input.getHeight():input.getWidth();
                    int orientedHeight=orientation>=5?input.getWidth():input.getHeight();
                    double scale=Math.max((double)targetWidth/orientedWidth,(double)targetHeight/orientedHeight);
                    var transform=new AffineTransform();
                    transform.translate((targetWidth-orientedWidth*scale)/2,(targetHeight-orientedHeight*scale)/2);
                    transform.scale(scale,scale);
                    transform.concatenate(orientationTransform(orientation,input.getWidth(),input.getHeight()));
                    graphics.drawImage(input,transform,null);
                } finally { graphics.dispose();input.flush(); }
                try (var bytes=new ByteArrayOutputStream()) {
                    if (!ImageIO.write(output,"jpeg",bytes)) throw invalidImage();
                    output.flush();return new Image(bytes.toByteArray(),targetWidth,targetHeight);
                }
            } finally { reader.dispose(); }
        } catch (IOException e) {
            throw invalidImage();
        }
    }
    /** Inspect bounded JPEG APP1 segments, accepting only an inline IFD0 orientation value. */
    private static int jpegOrientation(ImageInputStream stream)throws IOException {
        long start=stream.getStreamPosition();
        try {
            if(stream.readUnsignedShort()!=0xffd8)return 1;
            while(stream.getStreamPosition()-start<MAX_BYTES){
                if(stream.read()!=0xff)return 1;
                int marker;
                do{marker=stream.read();}while(marker==0xff && stream.getStreamPosition()-start<MAX_BYTES);
                if(marker<0 || marker==0 || marker==0xda || marker==0xd9)return 1;
                if(marker==0x01 || marker==0xd8 || (marker>=0xd0 && marker<=0xd7))continue;
                int length=stream.readUnsignedShort()-2;
                if(length<0 || stream.getStreamPosition()-start+length>MAX_BYTES)return 1;
                if(marker==0xe1){
                    // JPEG lengths are unsigned 16-bit, so this allocation is at most 65,533 bytes.
                    byte[] data=new byte[length];stream.readFully(data);
                    int orientation=exifOrientation(data);
                    if(orientation!=0)return orientation;
                }else stream.skipBytes(length);
            }
            return 1;
        }finally{stream.seek(start);}
    }
    private static int exifOrientation(byte[] data){
        if(data.length<14 || data[0]!='E' || data[1]!='x' || data[2]!='i' || data[3]!='f' || data[4]!=0 || data[5]!=0)return 0;
        boolean little=data[6]=='I' && data[7]=='I';
        if(!little && !(data[6]=='M' && data[7]=='M'))return 0;
        if(unsignedShort(data,8,little)!=42)return 0;
        long offset=unsignedInt(data,10,little);
        if(offset<8 || offset>data.length-8L)return 0;
        int directory=6+(int)offset;
        int count=unsignedShort(data,directory,little);
        if(directory+2L+12L*count>data.length)return 0;
        for(int index=0;index<count;index++){
            int entry=directory+2+12*index;
            if(unsignedShort(data,entry,little)==0x0112 && unsignedShort(data,entry+2,little)==3
                    && unsignedInt(data,entry+4,little)==1){
                int value=unsignedShort(data,entry+8,little);
                return value>=1 && value<=8?value:0;
            }
        }
        return 0;
    }
    private static int unsignedShort(byte[] data,int offset,boolean little){
        return little?(data[offset]&255)|((data[offset+1]&255)<<8):((data[offset]&255)<<8)|(data[offset+1]&255);
    }
    private static long unsignedInt(byte[] data,int offset,boolean little){
        long first=unsignedShort(data,offset,little),second=unsignedShort(data,offset+2,little);
        return little?first|(second<<16):(first<<16)|second;
    }
    /** Map stored pixels to upright coordinates while drawing directly into the bounded output. */
    private static AffineTransform orientationTransform(int orientation,int width,int height){
        return switch(orientation){
            case 2 -> new AffineTransform(-1,0,0,1,width,0);
            case 3 -> new AffineTransform(-1,0,0,-1,width,height);
            case 4 -> new AffineTransform(1,0,0,-1,0,height);
            case 5 -> new AffineTransform(0,1,1,0,0,0);
            case 6 -> new AffineTransform(0,1,-1,0,height,0);
            case 7 -> new AffineTransform(0,-1,-1,0,height,width);
            case 8 -> new AffineTransform(0,-1,1,0,0,width);
            default -> new AffineTransform();
        };
    }
    private static IllegalArgumentException invalidImage() { return new IllegalArgumentException(Messages.get("social_profile.invalid_image")); }
}
