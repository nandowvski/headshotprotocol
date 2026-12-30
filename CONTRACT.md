# Headshot Protocol, Phase 1 (beta): contract between modules

Counter-Strike-style browser FPS, Three.js 0.180 (`import * as THREE from 'three'`), ES modules in src/, bundled later into ONE
index.html. No external assets: geometry, textures, audio all procedural. Comments and visible text in Brazilian Portuguese.
READ FIRST: the owner's spec (load tool `mcp__hearthbot__read_messages_by_id` via ToolSearch if needed; message_ids ["cmsg_01U4YeFZy4dJn2yQChtgcjRg3nWT5y4x5bte3MFDv2mJYk"], full_bodies true; read-only, never post; it wins over everything), `src/main.js` (wiring, FIXED), `src/config.js` (every tuning
number, shared by logic, sound and animation), `src/look.js`, `src/bus.js`, `src/hud.js`.
Edit ONLY the files you own. If config or another file must change, say it in your report; do not edit it.
Out of scope: online, lobby, economy, skins, bomb, bots that shoot. No blood.

PERFORMANCE IS TOP PRIORITY (150-200+ fps on an ordinary gaming PC): zero allocations per frame in update paths, pools, shared geometry
and materials, merged static geometry, few draw calls (whole frame under ~120), low poly. No postprocessing, no point lights that toggle
(changing light count recompiles shaders). Everything must behave the same at dt=1/30 and dt=1/240. No visible jerks: use damped/smoothed values.

Axes: Y up, metres. yaw 0 looks at -Z, positive yaw turns left (camera.rotation.y); order YXZ. Character/player `position` = FEET.
A character with yaw 0 FACES -Z.

## Modules
input.js   createInput({canvas,bus}) -> { move:{x,y} (x right, y forward, length<=1), isDown(a), pressed(a) (this frame), consumeLook()->{x,y}
           radians since last call (reused object), setSensitivity(mult), capture()->Promise<bool>, release(), exitFullscreen(), endFrame(),
           simulate(action,down), simulateLook(countsX,countsY) }
           Actions: forward back left right jump crouch walk fire alt reload slot1..slot5 last (Q: previous weapon) score buy chatAll chatTeam wheelUp wheelDown
           WASD/arrows, Space, Ctrl or C crouch, Shift, left/right mouse, R, 1-5, Q, wheel, Tab score, B buy, T/Y chat. Default movement is RUN; Shift = silent walk. Use event.code. preventDefault on every key/mouse/context
           menu/wheel/drag while captured. capture(): requestFullscreen + pointer lock {unadjustedMovement:true} with fallback to plain lock, retry over
           Chrome's ~1.3 s cooldown after Esc, resolve false if refused (main shows the message); fullscreen refusal alone is not failure.
           navigator.keyboard.lock (if present) for all game keys EXCEPT Escape so Ctrl+W/Ctrl+D etc. never hit the browser; also a
           beforeunload guard while captured. Emit 'releaseInput' on lock loss, blur, tab hidden, fullscreen exit. Discard mouse events before lock is confirmed, the first
           one after it, and absurd spikes. The Play click must not shoot. Clear all held keys on release.
player.js  createPlayer({camera,world,input,bus}) -> { state:{position,velocity,yaw,pitch,onGround,crouch 0..1,running,speed (horizontal),stride (phase in
           steps, 1 per footfall, drives bob and footsteps),landing 0..1 (decaying),health,category}, update(dt), reset(), setBodies(bodies), setCategory(cat) (smooth
           weight transition), setAds(amount 0..1, fovFactor, scoped), addRecoil(pitch,yaw,recoverTime), setFov(horizontal degrees at 16:9) }
           Owns camera position/rotation/fov. Recoil: springy kick that returns; mouse compensation by the player must not over-return. FOV changes always smooth;
           fovFactor multiplies the fov tan. Look speed scales with zoom.
world.js   createWorld({scene,renderer,bus}) -> { colliders (AABB {min,max,surface}) plus ramps handled inside: collision API used by player & characters:
           moveBody(position, velocity, dt, {radius,height,stepHeight}) -> {onGround,surface,hitWall,groundNormal} (mutates position/velocity; circle-vs-box in XZ so corners slide, no sticking,
           no tunnelling at 0.05 s dt, step-up, ramps walkable without hopping, down-ramp sticks when wasOnGround passed), canStand(position,radius,height),
           raycast(origin,dir,maxDist,out) -> bool filling out={distance,point,normal,surface}, spawn:{position,yaw}, bots:[{position,yaw,route?:[{x,z,gait}]}]
           (2-3 still, 2-3 moving; gait 'walk'|'run'|'crouch'|'jump'), menuCamera:{position,target}, setQuality(q), }; lights, sky, shadows, map.
           player.js must be able to work with only moveBody/canStand. surfaces 'concrete' 'metal' 'wood' 'sand'.
characters.js createCharacters({scene,world,player,bus}) -> { list, bodies:[{position,radius,height,active,velocity}] , raycast(origin,dir,maxDist,out)->bool filling
           {character,part,distance,point,normal}, damage(character, amount, {part,point,direction,distance}) (amount already final), update(dt), reset(), setQuality(q),
           character.isBehind(point) -> bool (point in the rear ~100° arc), character.position, character.yaw }   parts: head torso arm leg
effects.js createEffects({scene,camera,world,bus}) -> { setMuzzleSource(fn(outVector3)), update(dt), reset(), setQuality(q) }: tracers, impact dust/sparks, decals, hit puffs. Driven by events.
weapons.js createWeapons({camera,world,characters,player,input,bus}) -> { state:{id,name,kind,category,mag,reserve,action:'idle'|'equip'|'reload'|'bolt'|'quick'|'heavy',
           progress 0..1 of the action, shotAge (s since last shot), shotIndex (in the spray), ads 0..1, scoped (bool, ads>0.85 with scope), spread (rad, cone half-angle)}, update(dt), reset(), select(id) }
           Logic only, no meshes. Starts holding the AK. Remembers the model chosen per category and ammo per weapon.
view/rig.js createView({viewScene,viewCamera,camera,player,weapons,bus}) -> { muzzleWorld(outVector3) (world position of the muzzle), update(dt), reset(), setQuality(q) }
           Pure function of weapons.state and player.state plus springs. viewCamera sits at the origin looking to -Z; the rig puts gun + hands there, with lights, muzzle flash, casings.
view/rifles.js, pistols.js, knives.js each `export const MODELS = { id: def }`, def = {
             build() -> { root:Group (muzzle to -Z, up +Y, origin at the grip), parts:{...}, handR, handL (from buildHand(side) in view/hands.js), muzzle:Object3D, eject:Object3D|null },
             hip:{p:[x,y,z],r:[x,y,z]}, ads:{p,r} (iron sights exactly on the view axis), scale?,
             pose(model, state, out) } : called every frame; places parts and hands from state.action/progress/shotAge and ADDS to out={px,py,pz,rx,ry,rz} (offset of the whole gun). No allocation.
             The reload phase fractions come from CONFIG.weapons[id].phases; bolt cycle from boltPhases. Real length scale (metres), low poly (<900 tris per gun), merge what never moves.

## Events (bus.emit(name, data)); emitter in brackets
footstep [player] {position,surface,gait:'walk'|'run'|'crouch',foot:'L'|'R'}   jump [player] {position,surface}   land [player] {position,surface,impact 0..1}
shot [weapons] {weapon,origin,direction,end (Vector3 where it stopped),hit:'world'|'character'|null} per trigger pull   dryfire {weapon}   equip {weapon}
reload {weapon,phase:'start'|'magout'|'magin'|'bolt'|'end'|'cancel'}   bolt {weapon,phase:'open'|'close'}   ads {weapon,active}
swing {weapon,heavy}   knifeHit {weapon,heavy,target:'world'|'character',point,normal,surface}
impact {point,normal,surface}   hit [characters] {character,part,damage,killed,point,direction,distance}   death {character,position}   respawn {character}
releaseInput [input]   ui [main] {kind:'start'|'resume'|'pause'|'menu'}
Event payload objects/vectors may be reused by the emitter: copy what you keep.

## Look (changed by the owner on 2026-12-28, wins over the older cartoon wording)
Owner's words: "too cartoonish; a bit more realistic but not so much, STILL KEEP the cartoon graphics, just not as cartoonish. Guns, map and characters should be more detailed, more worked on. Must stay light."
Target: STYLISED SEMI-REALISM, like Valorant / Overwatch props / Team Fortress 2 with modern soldiers: clean readable shapes with slightly simplified forms, natural proportions, believable materials (concrete, plaster, sand, wood,
gunmetal, cloth) painted with soft gradients, bevel highlights and light wear, colours a little richer than real life, plenty of modelled detail on what the player looks at most (guns first). Not photoreal, not drab grey, and no longer a comic: NO ink
outlines on map, guns, hands, effects; no toy proportions, no big eyes, no comic stars. PALETTE in look.js is the starting point; nudge saturation if it looks dull.
ONLY characters have an outline and it means TEAM: enemy red, ally blue (TEAM in look.js), always on, in every quality level, toneMapped:false, clearly visible at 45 m but thin up close.
look.js exports only PALETTE, TEAM, matte(color, opts) (Lambert). toon/inkMaterial/outline are gone. The renderer uses ACES filmic tone mapping at exposure 1: tune lights and colours for it (custom ShaderMaterials
must include <tonemapping_fragment> before <colorspace_fragment> or set toneMapped false consciously).
Teams: world.bots entries carry team:'enemy'|'ally'; characters expose character.team. Friendly fire rule is in CONFIG.ally and applied by weapons.js; characters.damage applies the amount it gets.

## Testing
`tools/browser.mjs`: `const {page,errors,close}=await open()` opens the game with `?test`: no automatic loop; `window.__game` exposes everything:
`__game.step(1/60)`, `__game.render()`. Pointer lock is unreliable headless: use input.simulate*. No GPU here: rendering is slow, so step many times
and render only the frames you look at. Other modules may not exist yet: test yours with your own `tools/<module>.html` + `tools/<module>.test.mjs` with small stubs.
LOOK at your screenshots (Read tool) in `shots/<module>-*.png` and fix what looks bad. Browser and CPU are shared by 7 agents: keep runs short. Always await close().
Report briefly: done, verified (with numbers), known gaps, problems in others' files. Do not start agents, publish, use git, or message anyone.

## Vidro que quebra (pedido do dono, 2026-12-30)
Todo vidro de janela com `pane: true` no mapa quebra inteiro no primeiro contato e volta no `roundStart` ou quando o mapa é montado. Hoje: a janela do meio do Paraíso e as janelas das casas da ilha.
- `world.breakGlass(ponto, raio)`: quebra todos os vidros inteiros no raio que o ponto enxerga (parede protege); devolve quantos. É a função para fogo e granada. Funciona online sozinha: chame em UM computador só, o de quem causou, ou em todos, tanto faz.
- `explode` (6 m), `bombExplode` (22 m) e `bombaCaiu` (7 m) já quebram vidro sem chamar nada.
- `world.smash(hit, dir)`: quebra se o `raycast` acertou vidro (`hit.pane >= 0`). `world.smashLine(origem, dir, metros)`: tudo no caminho. `world.breakPane(id, {point, direction, quiet, remote})`, `world.mendGlass()`, `world.panes`, `world.broken`.
- Eventos: `glassBreak {id, pane, point, direction, quiet, remote}` e `glassMend`. Quem recebe pela rede usa `remote: true`, para não reenviar. Cacos: src/glass.js. Som: `vidro` em audio.js.
- Bala atravessa sem perder dano. Vidro inteiro segura o corpo; pular nele quebra.
- Testes: tools/vidro.test.mjs, tools/vidro.net.test.mjs; prints: tools/vidro.shots.mjs.

## Publicar e número da versão (pedido do dono, 2026-12-30)
O menu mostra a versão no canto (`#version`). Começou em 0.020 e cada atualização publicada soma 10: 0.030, 0.040... Ninguém escreve o número à mão:
`node tools/build.mjs` lê o último publicado em `origin/main` (numero.txt e versao.txt) e soma 10 se o jogo mudou.
1. `git fetch && git merge origin/main`. Conflito em index.html, versao.txt ou numero.txt: aceite qualquer lado, o passo 2 refaz os três.
2. `node tools/build.mjs`, sempre depois de juntar a main; teste, `git add -A` e commit.
3. `git push origin HEAD:main HEAD:gh-pages`. Se for recusado, alguém publicou antes: volte ao passo 1. Nunca force o push.

## Second update (owner's words on 2026-12-28; wins over anything older above)
Slots: 1 primary, 2 pistol, 3 knife, 4 explosive grenade (`he`), 5 flashbang (`flash`). weapons.state also has `slot` and, for grenades, `kind:'grenade'`, `mag` = how many are left, `throwKind:'long'|'short'`.
Grenade actions in state.action: 'equip', 'pull' (progress 0..1 over cfg.pull: pin comes out, arm goes back), 'hold' (armed, waiting for the button to be released; may last forever, progress 1),
'throw' (progress 0..1 over cfg.throwTime; the grenade leaves the hand at cfg.releaseAt; from then on the hand is EMPTY; when it ends another equip follows, or the previous weapon comes back if none is left). 'pull'/'hold' can be cancelled by switching weapon.
src/grenades.js createGrenades({scene,world,characters,player,bus}) -> { throwOne(id, origin, direction, kind), update(dt), reset(), active } : flight, bounces, fuse, blast damage, who gets blinded. Uses `worldModel(id)` from view/grenades.js.
characters.blind(character, seconds): that bot is flashed. weapons.buy(id): gives it full and puts it in the hand.
New events: pin {weapon}   throw {weapon,kind}   bounce {weapon,position,surface,speed (m/s)}   explode {position,surface}   flash {position,blind (0..1, how strongly the PLAYER is blinded),time (s)}
            buy {weapon}   noGrenade {weapon}   chat {team:bool}   ui kinds also 'open'|'close' (overlays)
setQuality(q): `q.detail` 0 Baixo, 1 Médio, 2 Alto. Owner: "Alto = more detailed, really beautiful textures; Médio = textures a little lower but more FPS; Baixo = worse look, but FPS very high".
The three must be CLEARLY different in screenshots of the same view. Measured on the owner's PC (RX 6700 XT, 1080p): today ~1.1 ms per frame at every level, so Alto can afford about 2x today's GPU cost; Baixo must cost much less than today, CPU too (fewer draw calls), because many players have weak integrated GPUs.
setQuality runs mid-game from the pause menu: no leaks, no long freeze (<300 ms), any order of levels.
Loadout, buying, scoreboard and chat live in src/overlays.js (`weapons.setLoadout`, `weapons.buy`); key bindings in src/keys.js (settings.keys, `input.setKeys`); while a buy menu or chat is open `input.setUi('cursor'|'typing')` redirects mouse and keyboard, pointer lock stays on.
Settings also: autoReload, crouchToggle, scopeToggle (sniper scope by click, default on), scopeRifle (same for Galil, Parafal, SG 553 and AUG, default on), crossW, crossH, crossThick, crossGap, crossEdge, crossStyle ('cruz'|'ambos'|'ponto'). `streak {count}` [hud] fires on every enemy kill. Crouched on the ground = spread 0 (snipers only when scoped). Mid-air the mouse bends the trajectory (player.airSteer).

Varar (06:28-06:43 UTC): world.exit(origin,dir,at,out) acha a saída do obstáculo; ballistics.pierced(cfg,surface,path,total) devolve a parte do dano que
sobra ou 0 (bala parou). Só category sniper passa de CONFIG.pierce.reach (0,9 m por dentro). world.raycast(...,clear=true) ignora vidro (granadas).
cfg.headAlways (Deagle, AWP): na cabeça não perde os 25% do movimento e mata varando a menos de CONFIG.pierce.corner (0,25 m) da borda do obstáculo (world.nearEdge); pelo meio, não. src/info.js é a ficha da arma e usa estas mesmas contas.
