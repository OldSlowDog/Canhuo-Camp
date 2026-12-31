import { view } from '../core/Viewport.js';

export var renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,Math.min(view.vw,view.vh)<640?1.85:2));
renderer.setSize(view.w,view.h);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
document.getElementById('scene').appendChild(renderer.domElement);

export var scene=new THREE.Scene();
scene.background=new THREE.Color(0x2c3247);
scene.fog=new THREE.Fog(0x2c3247,36,82);
export var hemi=new THREE.HemisphereLight(0x8fa3c7,0x4a3b2a,0.75);scene.add(hemi);
export var sun=new THREE.DirectionalLight(0xffb066,2.0);
sun.position.set(-18,16,8);sun.castShadow=true;
sun.shadow.mapSize.set(Math.min(view.vw,view.vh)<640?1024:2048,Math.min(view.vw,view.vh)<640?1024:2048);
sun.shadow.camera.left=-24;sun.shadow.camera.right=24;
sun.shadow.camera.top=24;sun.shadow.camera.bottom=-24;
sun.shadow.camera.far=80;sun.shadow.bias=-0.0002;
sun.shadow.normalBias=0.03;sun.shadow.radius=5;
scene.add(sun);scene.add(sun.target);
export var fill=new THREE.DirectionalLight(0x6f87b8,0.48);
fill.position.set(14,10,-12);scene.add(fill);

