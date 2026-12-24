package br.com.organizador.sicoobpro;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import java.io.IOException;
import java.io.ByteArrayInputStream;

/** Local WebView, with no network permission. */
public final class MainActivity extends Activity {
    private String export;
    public class Files {
        @JavascriptInterface public void exportar(String data) {
            runOnUiThread(()->{
                export=data;
                startActivityForResult(new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT)
                    .setType("application/json").addCategory(android.content.Intent.CATEGORY_OPENABLE)
                    .putExtra(android.content.Intent.EXTRA_TITLE,"SicoobPRO-"+System.currentTimeMillis()+".json"),201);
            });
        }
        @JavascriptInterface public void importar() {
            runOnUiThread(()->startActivityForResult(new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT)
                .setType("*/*").addCategory(android.content.Intent.CATEGORY_OPENABLE),202));
        }
    }
    private void notifyUser(String text){
        runOnUiThread(()->android.widget.Toast.makeText(this,text,android.widget.Toast.LENGTH_LONG).show());
    }
    @Override protected void onActivityResult(int request,int result,android.content.Intent intent){
        super.onActivityResult(request,result,intent);
        String content=export;export=null;
        if(result!=RESULT_OK||intent==null||intent.getData()==null)return;
        new Thread(()->{
            try{
                if(request==201){
                    try(java.io.OutputStream out=getContentResolver().openOutputStream(intent.getData(),"wt")){
                        out.write(content.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    }
                    runOnUiThread(()->new android.app.AlertDialog.Builder(this)
                        .setTitle("Backup salvo").setMessage("Deseja compartilhar o arquivo agora?")
                        .setNegativeButton("Concluir",null).setPositiveButton("Compartilhar",(d,w)->{
                            android.content.Intent share=new android.content.Intent(android.content.Intent.ACTION_SEND)
                                .setType("application/json").putExtra(android.content.Intent.EXTRA_STREAM,intent.getData())
                                .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            share.setClipData(android.content.ClipData.newRawUri("Backup",intent.getData()));
                            startActivity(android.content.Intent.createChooser(share,"Compartilhar backup"));
                        }).show());
                }else if(request==202){
                    try(java.io.InputStream in=getContentResolver().openInputStream(intent.getData())){
                        java.io.ByteArrayOutputStream buffer=new java.io.ByteArrayOutputStream();
                        byte[] bytes=new byte[16384];int n;
                        while((n=in.read(bytes))!=-1){
                            if(buffer.size()+n>32000000)throw new IOException();
                            buffer.write(bytes,0,n);
                        }
                        String arg=org.json.JSONObject.quote(buffer.toString("UTF-8"));
                        runOnUiThread(()->web.evaluateJavascript("window.receber?.("+arg+")",null));
                    }
                }
            }catch(Exception e){notifyUser("Falha no arquivo. Verifique o espaço e o limite de 32 MB.");}
        }).start();
    }
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    WebView web;
    private LocalDatabase database;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        web = new WebView(this);
        android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
        frame.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
            getWindow().setDecorFitsSystemWindows(false);
        }
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        database = new LocalDatabase(this);
        web.addJavascriptInterface(database,"BancoLocal");
        web.addJavascriptInterface(new Files(),"Arquivos");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String file = url.substring(ORIGIN.length());
                    String mime = switch(file) {
                        case "index.html" -> "text/html";
                        case "app.js" -> "application/javascript";
                        case "app.css" -> "text/css";
                        default -> null;
                    };
                    if (mime != null) {
                        try {
                            return new WebResourceResponse(mime, "UTF-8", getAssets().open(file));
                        } catch (IOException ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(frame);
        web.loadUrl(ORIGIN+"index.html");
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.proBack?.() === true", value -> {
            if (!"true".equals(value)) moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        web.destroy();
        if(database!=null)database.close();
        super.onDestroy();
    }
}
