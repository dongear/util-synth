import {defineConfig} from 'vite'
import {viteSingleFile} from 'vite-plugin-singlefile'
import {fileURLToPath} from 'node:url'
const here=(p)=>fileURLToPath(new URL(p,import.meta.url))
export default defineConfig({
 root:here('../module-2/'),base:'./',
 plugins:[
  {name:'util-native-audio',enforce:'pre',resolveId(source){if(source==='./audio.js')return here('./ui-engine.js')}},
  viteSingleFile()
 ],
 build:{outDir:here('./build-ui/'),emptyOutDir:true,target:'safari15'},
})
