package com.yieldengine.utils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.Arguments;
import org.springframework.mock.web.MockMultipartFile;
import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import static org.junit.jupiter.api.Assertions.*;
class ProfileImageProcessorTest {
    private byte[] png(int width,int height)throws Exception{
        var bytes=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(width,height,BufferedImage.TYPE_INT_ARGB),"png",bytes);return bytes.toByteArray();
    }
    @Test void normalizesAvatarToRealJpegAndFixedSquare()throws Exception{
        var result=ProfileImageProcessor.normalize(new MockMultipartFile("file","../private.png","image/png",png(800,300)),"AVATAR");
        assertEquals(512,result.width());assertEquals(512,result.height());assertEquals(0xff,result.bytes()[0]&255);assertEquals(0xd8,result.bytes()[1]&255);
        var decoded=ImageIO.read(new ByteArrayInputStream(result.bytes()));assertEquals(512,decoded.getWidth());assertEquals(512,decoded.getHeight());
    }
    @Test void coverIsARealWideJpeg()throws Exception{
        var result=ProfileImageProcessor.normalize(new MockMultipartFile("file","cover.png","image/png",png(400,500)),"COVER");
        var decoded=ImageIO.read(new ByteArrayInputStream(result.bytes()));assertEquals(1600,decoded.getWidth());assertEquals(600,decoded.getHeight());
    }
    @Test void rejectsSvgEvenWhenCalledJpeg(){
        assertThrows(IllegalArgumentException.class,()->ProfileImageProcessor.normalize(new MockMultipartFile("file","x.jpg","image/jpeg","<svg onload='alert(1)'/>".getBytes()),"AVATAR"));
    }
    @Test void rejectsTruncatedFakeJpegWithValidMagic(){
        assertThrows(IllegalArgumentException.class,()->ProfileImageProcessor.normalize(new MockMultipartFile("file","x.jpg","image/jpeg",new byte[]{(byte)255,(byte)216,(byte)255,(byte)224,0,4,60,62}),"AVATAR"));
    }
    @Test void rejectsOversizedOrEmptyUploads(){
        assertThrows(IllegalArgumentException.class,()->ProfileImageProcessor.normalize(new MockMultipartFile("file",new byte[0]),"AVATAR"));
        assertThrows(IllegalArgumentException.class,()->ProfileImageProcessor.normalize(new MockMultipartFile("file",new byte[(int)ProfileImageProcessor.MAX_BYTES+1]),"COVER"));
    }
    @Test void checksDimensionsBeforeAllocatingDecodedImage()throws Exception{
        var file=new MockMultipartFile("file","wide.png","image/png",png(12001,1));
        assertThrows(IllegalArgumentException.class,()->ProfileImageProcessor.normalize(file,"COVER"));
    }
    private static final Color[] QUADRANTS={Color.RED,Color.GREEN,Color.BLUE,Color.YELLOW};
    private static final int[][] UPRIGHT_QUADRANTS={
            {0,1,2,3},{1,0,3,2},{3,2,1,0},{2,3,0,1},
            {0,2,1,3},{2,0,3,1},{3,1,2,0},{1,3,0,2}
    };
    static Stream<Arguments> orientations(){
        return IntStream.rangeClosed(1,8).boxed().flatMap(value->Stream.of(Arguments.of(value,false),Arguments.of(value,true)));
    }
    @ParameterizedTest @MethodSource("orientations")
    void appliesEveryExifRotationAndReflectionBeforeAvatarCrop(int orientation,boolean little)throws Exception{
        byte[] jpeg=withApp1(quadrantJpeg(600,400),exif(orientation,little));
        var result=ProfileImageProcessor.normalize(new MockMultipartFile("file","phone.jpg","image/jpeg",jpeg),"AVATAR");
        var decoded=ImageIO.read(new ByteArrayInputStream(result.bytes()));
        assertQuadrants(decoded,UPRIGHT_QUADRANTS[orientation-1]);
        assertFalse(new String(result.bytes(),StandardCharsets.ISO_8859_1).contains("Exif\0\0"),"Original metadata must not be served");
    }
    @ParameterizedTest @CsvSource({"6","8"})
    void cropsWideCoverInUprightPhonePhotoCoordinates(int orientation)throws Exception{
        byte[] jpeg=withApp1(quadrantJpeg(800,1200),exif(orientation,false));
        var result=ProfileImageProcessor.normalize(new MockMultipartFile("file","phone.jpg","image/jpeg",jpeg),"COVER");
        var decoded=ImageIO.read(new ByteArrayInputStream(result.bytes()));
        assertEquals(1600,decoded.getWidth());assertEquals(600,decoded.getHeight());
        assertQuadrants(decoded,UPRIGHT_QUADRANTS[orientation-1]);
    }
    @Test void skipsNonExifApp1BeforeFindingOrientation()throws Exception{
        byte[] jpeg=withApp1(withApp1(quadrantJpeg(600,400),exif(6,true)),"http://ns.adobe.com/xap/1.0/\0fixture".getBytes(StandardCharsets.US_ASCII));
        var result=ProfileImageProcessor.normalize(new MockMultipartFile("file","phone.jpg","image/jpeg",jpeg),"AVATAR");
        assertQuadrants(ImageIO.read(new ByteArrayInputStream(result.bytes())),UPRIGHT_QUADRANTS[5]);
    }
    @ParameterizedTest @CsvSource({"OFFSET","COUNT","TYPE","VALUE"})
    void ignoresMalformedExifWithoutFollowingUntrustedOffsets(String malformed)throws Exception{
        byte[] metadata=exif(6,false);var bytes=ByteBuffer.wrap(metadata).order(ByteOrder.BIG_ENDIAN);
        switch(malformed){
            case "OFFSET" -> bytes.putInt(10,-1);
            case "COUNT" -> bytes.putShort(14,(short)65535);
            case "TYPE" -> bytes.putShort(18,(short)4);
            case "VALUE" -> bytes.putShort(24,(short)9);
        }
        var file=new MockMultipartFile("file","phone.jpg","image/jpeg",withApp1(quadrantJpeg(600,400),metadata));
        assertQuadrants(ImageIO.read(new ByteArrayInputStream(ProfileImageProcessor.normalize(file,"AVATAR").bytes())),UPRIGHT_QUADRANTS[0]);
    }
    private byte[] quadrantJpeg(int width,int height)throws Exception{
        var source=new BufferedImage(width,height,BufferedImage.TYPE_INT_RGB);var graphics=source.createGraphics();
        try{for(int i=0;i<4;i++){graphics.setColor(QUADRANTS[i]);graphics.fillRect((i%2)*width/2,(i/2)*height/2,width/2,height/2);}}
        finally{graphics.dispose();}
        var bytes=new ByteArrayOutputStream();ImageIO.write(source,"jpeg",bytes);source.flush();return bytes.toByteArray();
    }
    private byte[] exif(int orientation,boolean little){
        var bytes=ByteBuffer.allocate(32).order(little?ByteOrder.LITTLE_ENDIAN:ByteOrder.BIG_ENDIAN);
        bytes.put(new byte[]{'E','x','i','f',0,0});bytes.put((byte)(little?'I':'M'));bytes.put((byte)(little?'I':'M'));
        bytes.putShort((short)42).putInt(8).putShort((short)1).putShort((short)0x0112).putShort((short)3).putInt(1);
        bytes.putShort((short)orientation).putShort((short)0).putInt(0);return bytes.array();
    }
    private byte[] withApp1(byte[] jpeg,byte[] metadata)throws Exception{
        var bytes=new ByteArrayOutputStream();bytes.write(jpeg,0,2);var segment=new DataOutputStream(bytes);
        segment.writeShort(0xffe1);segment.writeShort(metadata.length+2);segment.write(metadata);bytes.write(jpeg,2,jpeg.length-2);return bytes.toByteArray();
    }
    private void assertQuadrants(BufferedImage image,int[] expected){
        for(int index=0;index<4;index++){
            var actual=new Color(image.getRGB(image.getWidth()*(index%2==0?1:3)/4,image.getHeight()*(index<2?1:3)/4));
            var color=QUADRANTS[expected[index]];
            assertTrue(Math.abs(color.getRed()-actual.getRed())<35 && Math.abs(color.getGreen()-actual.getGreen())<35 && Math.abs(color.getBlue()-actual.getBlue())<35,
                    "Unexpected color in quadrant "+index+": expected "+color+", got "+actual);
        }
    }
}
