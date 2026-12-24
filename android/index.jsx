import './mobile.css'
import {createRoot} from 'react-dom/client'
import Organizer from './Organizer'
import '../app/globals.css'
import {send} from './local.mjs'

createRoot(document.getElementById('root')).render(<Organizer local send={send}/>)
