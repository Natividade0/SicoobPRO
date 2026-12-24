package br.com.organizador.sicoobpro;

import android.content.Context;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONObject;

/** SQLite stores only encrypted records and the identifiers needed to locate them. */
public final class LocalDatabase extends SQLiteOpenHelper {
    LocalDatabase(Context context) { super(context, "SicoobPRO.db", null, 1); }
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE records (kind TEXT NOT NULL, owner TEXT NOT NULL, pa INTEGER NOT NULL, id TEXT NOT NULL, PRIMARY KEY(kind,owner,pa,id))");
        db.execSQL("CREATE TABLE parts (kind TEXT NOT NULL, owner TEXT NOT NULL, pa INTEGER NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(kind,owner,pa,id,n))");
        db.execSQL("CREATE TABLE metadata (name TEXT PRIMARY KEY)");
    }
    @Override public void onUpgrade(SQLiteDatabase db,int oldVersion,int newVersion) {
        throw new IllegalStateException("Migração não implementada");
    }
    private static String[] keys(String kind,String owner,int pa,String id){
        return new String[]{kind,owner,Integer.toString(pa),id};
    }
    private static final String KEY="kind=? AND owner=? AND pa=? AND id=?";
    private static String kindOf(String kind){
        if(!kind.equals("users")&&!kind.equals("tasks")&&!kind.equals("ink")&&!kind.equals("drafts"))throw new IllegalArgumentException();
        return kind;
    }
    private void write(SQLiteDatabase db, String kind,JSONObject row,boolean migrate) throws Exception {
        kindOf(kind);
        String owner=kind.equals("users")?row.getString("email"):row.getString("uid");
        int pa=kind.equals("users")?-1:row.getInt("pa");
        String id=kind.equals("users")?owner:kind.equals("ink")?String.format(java.util.Locale.ROOT,"%020d",row.getLong("seq")):row.getString("id");
        String[] key=keys(kind,owner,pa,id);
        if(migrate){
            try(Cursor cursor=db.rawQuery("SELECT 1 FROM records WHERE "+KEY,key)){if(cursor.moveToFirst())return;}
        }
        ContentValues meta=new ContentValues();
        meta.put("kind",kind);meta.put("owner",owner);meta.put("pa",pa);meta.put("id",id);
        db.insertWithOnConflict("records",null,meta,SQLiteDatabase.CONFLICT_REPLACE);
        db.delete("parts",KEY,key);
        String data=row.toString();
        // Keep each cursor row well below Android CursorWindow's size limit.
        for(int i=0,n=0;i<data.length();n++){
            ContentValues part=new ContentValues(meta);part.put("n",n);
            int end=Math.min(i+65536,data.length());
            if(end<data.length()&&Character.isHighSurrogate(data.charAt(end-1)))end--;
            part.put("payload",data.substring(i,end));i=end;
            db.insertOrThrow("parts",null,part);
        }
    }
    private JSONObject read(SQLiteDatabase db,String kind,String owner,int pa,String id)throws Exception{
        StringBuilder payload=new StringBuilder();
        try(Cursor c=db.rawQuery("SELECT payload FROM parts WHERE "+KEY+" ORDER BY n",keys(kind,owner,pa,id))){
            while(c.moveToNext())payload.append(c.getString(0));
        }
        if(payload.length()==0)throw new IllegalStateException("Registro incompleto");
        return new JSONObject(payload.toString());
    }
    @JavascriptInterface public synchronized String call(String input) {
        JSONObject result=new JSONObject();
        try{
            JSONObject args=new JSONObject(input);
            SQLiteDatabase db=getWritableDatabase();
            String op=args.getString("op");
            if(op.equals("ready")){
                try(Cursor c=db.rawQuery("SELECT 1 FROM metadata WHERE name='indexeddb-v1'",null)){result.put("value",c.moveToFirst());}
            }else if(op.equals("finish")){
                db.execSQL("INSERT OR IGNORE INTO metadata VALUES('indexeddb-v1')");result.put("value",true);
            }else if(op.equals("read")){
                String kind=kindOf(args.getString("kind")),owner=args.getString("owner");
                int pa=args.optInt("pa",-2);
                JSONArray rows=new JSONArray();
                String where="kind=? AND owner=?"+(pa==-2?"":" AND pa=?");
                String[] params=pa==-2?new String[]{kind,owner}:new String[]{kind,owner,Integer.toString(pa)};
                try(Cursor c=db.rawQuery("SELECT pa,id FROM records WHERE "+where+" ORDER BY pa,id",params)){
                    while(c.moveToNext())rows.put(read(db,kind,owner,c.getInt(0),c.getString(1)));
                }
                result.put("value",rows);
            }else if(op.equals("batch")){
                JSONArray rows=args.getJSONArray("rows");
                db.beginTransaction();
                try{
                    for(int i=0;i<rows.length();i++){
                        JSONObject entry=rows.getJSONObject(i);
                        String kind=kindOf(entry.getString("kind"));
                        if(entry.optBoolean("delete")){
                            String[] key=keys(kind,entry.getString("owner"),entry.getInt("pa"),entry.getString("id"));
                            db.delete("parts",KEY,key);db.delete("records",KEY,key);
                        }else write(db,kind,entry.getJSONObject("row"),args.optBoolean("migrate"));
                    }
                    db.setTransactionSuccessful();
                }finally{db.endTransaction();}
                result.put("value",true);
            }else throw new IllegalArgumentException();
        }catch(Exception e){
            try{result.put("error","Falha no banco SQLite. Confira o espaço disponível.");}catch(Exception ignored){}
        }
        return result.toString();
    }
}
