package br.com.organizador.sicoobpro;

import android.app.Instrumentation;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

public class SmokeTest extends Instrumentation {
    MainActivity activity;
    boolean upgrade;
    @Override public void onCreate(Bundle args) { super.onCreate(args); upgrade="true".equals(args.getString("upgrade")); start(); }

    private String js(String code) throws Exception {
        ArrayBlockingQueue<String> results = new ArrayBlockingQueue<>(1);
        runOnMainSync(() -> activity.web.evaluateJavascript(code, results::offer));
        return results.poll(5,TimeUnit.SECONDS);
    }
    private void waitFor(String expression) throws Exception {
        for(int i=0;i<100;i++){
            if("true".equals(js("Boolean("+expression+")")))return;
            SystemClock.sleep(160);
        }
        throw new AssertionError(expression+" / "+js("document.body.innerText.slice(0,300)"));
    }
    private void click(String selector) throws Exception {
        waitFor("document.querySelector('"+selector+":not(:disabled)')");
        js("document.querySelector('"+selector+"').click()");
    }
    private void launch() throws Exception {
        Intent intent = new Intent(getTargetContext(),MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        activity=(MainActivity)startActivitySync(intent);
        waitFor("document.querySelector('.auth')");
    }
    private void account(String name,boolean create) throws Exception {
        if(create) click(".auth .link");
        js("document.querySelector('[name=email]').value='"+name+"@example.test';"+
           "document.querySelector('[name=password]').value='local-test-2026';");
        click(".auth .primary");
        waitFor("document.querySelectorAll('.folders button').length===8");
        click(".folders button");
        waitFor("document.querySelector('.activities .primary:enabled')");
    }
    private void collapsedInk() throws Exception {
        waitFor("document.querySelector('.ink-toggle').getAttribute('aria-expanded')==='false' && document.querySelector('canvas').getClientRects().length===0 && document.querySelector('dialog input[type=date]').getClientRects().length>0");
    }
    private void expandInk() throws Exception {
        collapsedInk();
        click(".ink-toggle");
        waitFor("document.querySelector('.ink-toggle').getAttribute('aria-expanded')==='true' && document.querySelector('canvas').offsetHeight>0 && document.body.innerText.includes('Salvo')");
    }
    private void collapseInk() throws Exception {
        click(".ink-toggle");
        collapsedInk();
        waitFor("document.querySelector('dialog') && document.querySelector('dialog .primary:enabled')");
    }
    private void draw() throws Exception {
        int[] pos=new int[2];
        runOnMainSync(()->activity.web.getLocationOnScreen(pos));
        js("document.querySelector('canvas').scrollIntoView({block:'center'})");
        SystemClock.sleep(250);
        int y=Integer.parseInt(js("Math.round((document.querySelector('canvas').getBoundingClientRect().top+60)*devicePixelRatio)"));
        long start=SystemClock.uptimeMillis();
        for(int i=0;i<=5;i++){
            int action=i==0?0:i==5?1:2;
            android.view.MotionEvent e=android.view.MotionEvent.obtain(start,SystemClock.uptimeMillis(),
                action,pos[0]+activity.web.getWidth()/3f+i*6,pos[1]+y,0);
            e.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
            sendPointerSync(e);
            e.recycle();
            SystemClock.sleep(20);
        }
    }
    @Override public void onStart(){
        Bundle result=new Bundle();
        try{
            String id="qa"+System.currentTimeMillis();
            launch();
            // The CI first installs version 1.1 and creates this account with a completed activity and ink.
            if (upgrade) {
                account("migrationseed",false);
                waitFor("document.querySelector('article .done') && document.body.innerText.includes('Teste')");
                click("article .square");
                expandInk();
                waitFor("document.querySelector(\"[aria-label=Desfazer]:enabled\") && document.body.innerText.includes('Salvo')");
                js("document.querySelector('[aria-label=Desfazer]').click()");
                waitFor("document.querySelector(\"[aria-label=Refazer]:enabled\") && document.body.innerText.includes('Salvo')");
                js("document.querySelector('[aria-label=Refazer]').click()");
                waitFor("document.querySelector(\"[aria-label=Desfazer]:enabled\") && document.body.innerText.includes('Salvo')");
                click("dialog .primary");
                waitFor("!document.querySelector('dialog')");
                if(!getTargetContext().getDatabasePath("SicoobPRO.db").isFile())throw new AssertionError("SQLite ausente");
                click("header button");
                click("header .row button:last-child");
                waitFor("document.querySelector('.auth')");
            }
            account(id,true);
            click(".activities .primary");
            waitFor("document.querySelector('dialog input')");
            collapsedInk();
            js("(()=>{let e=document.querySelector('dialog input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Teste');e.dispatchEvent(new Event('input',{bubbles:true}))})()");
            click("dialog .primary");
            waitFor("document.querySelector('article')");
            click("article .waiting");
            waitFor("document.querySelector('article .done')");
            runOnMainSync(()->activity.finish());
            waitForIdleSync();
            launch();
            account(id,false);
            waitFor("document.querySelector('article .done')");
            click("article .square");
            expandInk();
            waitFor("document.querySelector('canvas') && document.body.innerText.includes('Salvo')");
            draw();
            waitFor("document.querySelector(\"[aria-label=Desfazer]:enabled\") && document.body.innerText.includes('Salvo')");
            collapseInk();
            expandInk();
            waitFor("document.querySelector(\"[aria-label=Desfazer]:enabled\")");
            // Android Back first closes the paper without dismissing the activity editor.
            runOnMainSync(()->activity.onBackPressed());
            collapsedInk();
            expandInk();
            click("dialog .primary");
            waitFor("!document.querySelector('dialog')");
            click("article .square");
            expandInk();
            waitFor("document.querySelector(\"[aria-label=Desfazer]:enabled\") && document.body.innerText.includes('Salvo')");
            click("dialog .primary");
            waitFor("!document.querySelector('dialog')");
            click("header button");
            click(".quick .done");
            waitFor("document.querySelector('article .done')");
            click("header button");
            click("header .row button:last-child");
            waitFor("document.querySelector('.auth')");
            account(id+"b",true);
            waitFor("document.querySelector('.empty') && !document.querySelector('article')");
            result.putString("stream","PASS SicoobPRO");
            finish(Activity.RESULT_OK,result);
        }catch(Throwable e){
            result.putString("stream","FAIL "+e);
            finish(Activity.RESULT_CANCELED,result);
        }
    }
}
