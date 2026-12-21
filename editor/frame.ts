// The editor's entry. Orca answers a request for the entry with the frame's HTML page (only the page's own script tag
// gets the module), so nothing may import it; editor/main.ts is imported by its neighbours, hence this file.
import './main'
