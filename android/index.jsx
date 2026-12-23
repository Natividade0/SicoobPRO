import {createRoot} from 'react-dom/client'
import Organizer from '../app/organizer'
import '../app/globals.css'
import {send} from './local.mjs'

createRoot(document.getElementById('root')).render(<Organizer local send={send}/>)
