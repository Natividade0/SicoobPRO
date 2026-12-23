// Run on a development machine after npm ci when the shared interface changes.
// Gradle only needs the checked-in assets, so Code on the Go needs no Node runtime.
import {build} from 'esbuild'
await build({
 entryPoints:['android/index.jsx'],
 outfile:'app/src/main/assets/app.js',
 jsx:'automatic',bundle:true,minify:true,legalComments:'inline',
 target:'chrome100',define:{'process.env.NODE_ENV':'"production"'}
})
