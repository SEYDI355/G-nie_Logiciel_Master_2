/* Point d'entrée JavaScript de la page Fonctionnalités :
   démarre le réseau 3D (qui pilote les menus partagés et les figures Plotly),
   puis branche le panneau du réseau 2D sur ces mêmes contrôles. */
import { initialiserReseau3D } from './reseau3d/app.js';
import { initialiserReseau2D } from './reseau2d/app.js';

const api3D = initialiserReseau3D();
initialiserReseau2D(api3D);
