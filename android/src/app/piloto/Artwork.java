package app.piloto;

import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import java.io.*;
import java.util.UUID;

final class Artwork {
    // Amostra procedural: a descrição muda a paleta, não a composição.
    static Bitmap demo(String format, int seed) throws Exception {
        int[] size = Rules.size(format);
        int w = size[0], h = size[1];
        Bitmap bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        float hue = Math.floorMod(seed, 360);
        int top = Color.HSVToColor(new float[]{hue,.50f,.65f});
        paint.setShader(new LinearGradient(0,0,0,h,top,0xffffdec0, Shader.TileMode.CLAMP));
        c.drawRect(0,0,w,h,paint);
        paint.setShader(null);
        paint.setColor(0xffffedc2);
        c.drawCircle(.68f*w,.37f*h,.145f*Math.min(w,h),paint);
        for (int layer=0;layer<4;layer++) {
            paint.setColor(Color.HSVToColor(new float[]{hue,.34f+layer*.1f,.65f-layer*.13f}));
            Path wave = new Path();
            wave.moveTo(0,h);
            for (int x=0;x<=w;x+=2) {
                double t = (double)x/w;
                wave.lineTo(x,h*(float)(.54+layer*.092+.08*Math.sin(5*t+layer*1.9)+.03*Math.cos(t*11+layer)));
            }
            wave.lineTo(w,h);
            wave.close();
            c.drawPath(wave,paint);
        }
        return bitmap;
    }

    static void save(Context context, Bitmap image) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        ContentValues row = new ContentValues();
        row.put(MediaStore.Images.Media.DISPLAY_NAME, "Plataforma-" + UUID.randomUUID() + ".png");
        row.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
        row.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Plataforma");
        row.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, row);
        if (uri == null) throw new IOException();
        boolean done = false;
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null || !image.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new IOException();
            }
            row.clear();
            row.put(MediaStore.Images.Media.IS_PENDING, 0);
            done = resolver.update(uri,row,null,null) == 1;
            if (!done) throw new IOException();
        } finally { if (!done) resolver.delete(uri,null,null); }
    }
}
