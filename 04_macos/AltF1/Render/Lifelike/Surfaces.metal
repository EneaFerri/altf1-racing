#include <metal_stdlib>
#include <RealityKit/RealityKit.h>
using namespace metal;

// The lifelike surfaces (`LifelikeMaterials.swift`, 01_docs/macos.md#lifelike). Colours are linear.
// Every one reads its grain (`Grain.metal`) from its base colour and normal textures, and how wet it
// is (0 dry … 1 soaked) from its custom value's w.

constexpr sampler tiled(filter::linear, mip_filter::linear, address::repeat, max_anisotropy(16));
constexpr sampler tiledPlain(filter::linear, mip_filter::linear, address::repeat);

static float chance(float2 p) {
    uint h = uint(int(p.x)) * 374761393u + uint(int(p.y)) * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return float((h ^ (h >> 16)) & 0xffffffu) / 16777215.0;
}

static float2 turned(float2 p, float a) { return float2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }

static float3 unpacked(float3 n, float strength) { return normalize(float3((n.xy * 2 - 1) * strength, n.z * 2 - 1)); }

/// Lights a surface as if it faced `way` (in the world), whichever of its sides is seen.
static void face(realitykit::surface_parameters params, float3 way) {
    auto g = params.geometry();
    params.surface().set_normal(float3(dot(g.tangent(), way), dot(g.bitangent(), way), dot(g.normal(), way)));
}

/// Water on a surface: darker, smoother, its grain drowned.
static void soak(thread float3 &colour, thread float &rough, thread float3 &normal, float wet, float low) {
    float film = saturate(wet * (0.7 + low * 0.6));
    colour *= 1 - 0.42 * film;
    rough = mix(rough, 0.24, film);
    normal = normalize(mix(normal, float3(0, 0, 1), film * 0.65));
}

/// The road. U: metres right of the middle / 8, V: metres along the lap / 8. Custom value: the lap's
/// length (m; 0: a road without a racing line, the pit lane), the asphalt's own tone, unused, wet.
/// Custom texture, along the lap: the racing line's offset (m), braking 0…1, cornering −1…1 (+
/// right), the road's half width (m). The tint: its dust.
[[visible]] void roadSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().uv0() * 8;
    float4 given = params.uniforms().custom_parameter();
    auto grain = params.textures().base_color();
    auto bumps = params.textures().normal();
    float4 near = float4(grain.sample(tiled, m / 1.7));
    float4 turn = float4(grain.sample(tiled, turned(m, 0.65) / 5.3));
    float4 wide = float4(grain.sample(tiledPlain, m / float2(47, 83)));
    float4 long_ = float4(grain.sample(tiledPlain, float2(m.x / 9, m.y / 160)));
    float tone = near.r * 0.72 + turn.r * 0.28;
    float3 colour = given.y * (0.42 + tone * 1.25) * (0.8 + wide.g * 0.4) * float3(1, 0.985, 0.96);
    float rough = 0.93 - near.a * 0.08;
    float3 normal = unpacked(float3(bumps.sample(tiled, m / 1.7).rgb), 0.85);
    normal.xy += (float2(wide.b, long_.b) - 0.5) * 0.02;

    float half_ = 1e3, rubber = 0, tar = 0;
    if (given.x > 0) {
        float4 lap = float4(params.textures().custom().sample(tiledPlain, float2(m.y / given.x, 0.5), level(0)));
        half_ = lap.a;
        float off = m.x - lap.r;
        float onRoad = 1 - smoothstep(half_ - 0.2, half_ + 0.1, abs(m.x));
        float load = saturate(0.5 + lap.g * 0.5 + abs(lap.b) * 0.42);
        // The groove the field drives, its two wheel tracks darker, the wider worn-in band.
        float groove = exp(-off * off / 2.6) * 0.62 + exp(-pow((abs(off) - 0.78) / 0.3, 2.0)) * 0.4 + exp(-off * off / 16.0) * 0.22;
        rubber = groove * load * (0.72 + long_.b * 0.56) * onRoad;
        // Streaks laid along it.
        float streak = float(grain.sample(tiledPlain, float2(off / 2.3, m.y / 210)).b);
        rubber *= 0.75 + smoothstep(0.35, 0.75, streak) * 0.5;

        // Black lines where the wheels locked under braking, or spun away.
        for (int k = 0; k < 3; k++) {
            float lane = off / 0.58 + float(k) * 0.37 + 100;
            float id = floor(lane);
            float run = m.y / (31.0 + k * 13.0) + chance(float2(id, k * 7 + 1)) * 7;
            float seg = floor(run);
            float odds = chance(float2(id * 13 + k * 101, seg));
            float within = exp(-off * off / 14.0);
            if (odds > (0.02 + lap.g * 0.4 + abs(lap.b) * 0.08) * within) continue;
            float at = fract(run);
            float from = chance(float2(id, seg + 57)) * 0.35, to = from + 0.25 + chance(float2(id + 9, seg + 31)) * 0.4;
            float drift = (chance(float2(id + 5, seg)) - 0.5) * 0.35 * at;
            float side = abs(fract(lane) - 0.5 - drift);
            float mark = smoothstep(0.21, 0.13, side) * smoothstep(from, from + 0.12, at) * smoothstep(to, to - 0.03, at);
            rubber = max(rubber, mark * onRoad * (0.55 + 0.35 * chance(float2(id, seg + 3))) * (0.75 + near.r * 0.4));
        }

        // Resurfaced stretches: a lane's width of newer asphalt, its edges sealed.
        float cell = floor(m.y / 58);
        float which = chance(float2(cell, 5));
        if (which < 0.16 && abs(m.x) < half_) {
            float x0 = which < 0.08 ? -half_ : -0.02, x1 = which < 0.08 ? 0.02 : half_;
            float y0 = 6 + chance(float2(cell, 6)) * 12, y1 = 30 + chance(float2(cell, 7)) * 24;
            float y = m.y - cell * 58;
            float in_ = min(min(m.x - x0, x1 - m.x), min(y - y0, y1 - y));
            if (in_ > 0) colour *= chance(float2(cell, 8)) < 0.6 ? 0.8 : 1.14;
            tar = max(tar, 1 - smoothstep(0.012, 0.03, abs(in_)));
        }
        // The paver's joints, along the road and now and then across it.
        float wobble = (long_.g - 0.5) * 0.1;
        for (int k = -1; k <= 1; k++) {
            float joint = abs(m.x - k * min(4.3, half_ * 0.62) - wobble);
            tar = max(tar, (1 - smoothstep(0.008, 0.022, joint)) * smoothstep(0.42, 0.62, long_.b + (k == 0 ? 0.1 : 0)) * 0.8);
        }
        float across = m.y / 131 + 0.31;
        tar = max(tar, (1 - smoothstep(0.012, 0.03, abs(fract(across) - 0.5) * 131)) * step(chance(float2(floor(across), 3)), 0.55) * 0.8);
        tar *= onRoad;

        // Off the line: dust, thicker towards the edges and past them; crumbs of rubber outside a bend.
        float edge = smoothstep(half_ - 3.2, half_ + 0.4, abs(m.x));
        float dust = saturate((0.1 + edge * 0.55) * (1 - saturate(rubber * 1.6)) * smoothstep(0.25, 0.8, wide.b * 0.6 + turn.g * 0.5));
        colour = mix(colour, float3(params.material_constants().base_color_tint()) * (0.55 + near.r * 0.6), dust * 0.5);
        float outside = smoothstep(1.6, 2.8, -off * sign(lap.b)) * smoothstep(5.8, 3.6, abs(off)) * smoothstep(0.25, 0.7, abs(lap.b));
        float crumb = float(grain.sample(tiled, m / 2.9 + 0.4).a) * float(grain.sample(tiled, turned(m, 1.3) / 3.7).r);
        colour *= 1 - outside * smoothstep(0.34, 0.5, crumb) * 0.75;
    } else {
        // The pit lane, its tarmac tinted: evenly worn by everything that rolls through it.
        colour *= float3(params.material_constants().base_color_tint());
        rubber = (exp(-pow((abs(m.x) - 0.85) / 0.45, 2.0)) * 0.3 + 0.08) * (0.6 + long_.b * 0.7);
    }

    rubber = saturate(rubber);
    colour = mix(colour, float3(0.019, 0.019, 0.021) * (0.7 + near.r * 0.6), rubber * 0.82);
    rough = mix(rough, 0.7, rubber);
    normal = normalize(mix(normal, float3(0, 0, 1), rubber * 0.45));
    colour = mix(colour, float3(0.012), tar * 0.85);
    rough = mix(rough, 0.48, tar);
    soak(colour, rough, normal, given.w, 1 - near.a);

    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(half(mix(0.32, 0.36, max(rubber * 0.2, given.w))));
    params.surface().set_normal(normal);
}

/// Paint on asphalt (lines, boxes): thick and white, worn to the stones where cars run over it. The
/// tint: its colour.
[[visible]] void paintSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.7));
    float4 wide = float4(grain.sample(tiledPlain, m / 13));
    float worn = smoothstep(0.5, 0.78, wide.b * 0.65 + near.a * 0.5 - 0.08);
    float grime = smoothstep(0.4, 0.8, float(grain.sample(tiledPlain, turned(m, 0.8) / 4.1).g));
    float3 colour = float3(params.material_constants().base_color_tint()) * (0.86 + near.r * 0.2) * (1 - grime * 0.22);
    colour = mix(colour, float3(0.055), worn * 0.7);
    float rough = 0.62 + near.r * 0.16;
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / 1.7).rgb), 0.4);
    soak(colour, rough, normal, params.uniforms().custom_parameter().w, 1 - near.a);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.4h);
    params.surface().set_normal(normal);
}

/// A painted run-off. The custom texture: its colours, once across it; custom value: how much of
/// their brightness is kept.
[[visible]] void bandsSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.7));
    float4 wide = float4(grain.sample(tiledPlain, m / 17));
    float3 colour = float3(params.textures().custom().sample(tiled, params.geometry().uv0() * float2(1, -1)).rgb) * params.uniforms().custom_parameter().x;
    colour *= (0.74 + near.r * 0.42) * (0.88 + wide.g * 0.2);
    float worn = smoothstep(0.62, 0.95, wide.b * 0.6 + near.a * 0.45);
    colour = mix(colour, float3(0.07), worn * 0.45);
    float rough = 0.74 + near.r * 0.12;
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / 1.7).rgb), 0.6);
    soak(colour, rough, normal, params.uniforms().custom_parameter().w, 1 - near.a);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.35h);
    params.surface().set_normal(normal);
}

/// A painted kerb. U across it (0 by the road … 1), V along it in its colour blocks; the custom
/// texture: its colours. Rubbered along the road's side, dirty in its grooves.
[[visible]] void kerbSurface(realitykit::surface_parameters params) {
    float2 uv = params.geometry().uv0();
    float2 m = params.geometry().world_position().xz;
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.3));
    float4 wide = float4(grain.sample(tiledPlain, m / 11));
    constexpr sampler blocks(filter::linear, mip_filter::linear, address::repeat, max_anisotropy(16));
    float3 colour = float3(params.textures().custom().sample(blocks, uv * float2(1, -1)).rgb) * 0.72;
    colour *= 0.82 + near.r * 0.3;
    // Tyres' black, in long streaks, most of it where they climb on.
    float streak = float(grain.sample(tiledPlain, float2(uv.x * 0.9, uv.y / 37)).b);
    float rubber = smoothstep(0.38, 0.7, streak) * (1 - smoothstep(0.25, 0.95, uv.x)) * 0.62 + smoothstep(0.62, 0.85, wide.g) * 0.25;
    colour = mix(colour, float3(0.022), saturate(rubber));
    float chipped = smoothstep(0.62, 0.8, wide.b * 0.6 + near.a * 0.45);
    colour = mix(colour, float3(0.2, 0.195, 0.185), chipped * 0.6);
    float rough = 0.6 + near.r * 0.15;
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / 1.3).rgb), 0.4);
    soak(colour, rough, normal, params.uniforms().custom_parameter().w, 1 - near.a);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.4h);
    params.surface().set_normal(normal);
}

/// Grass, on the world's own grid. The tint: its sunny tone; the custom value's xyz: its deep one.
[[visible]] void grassSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    float4 given = params.uniforms().custom_parameter();
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.15));
    float4 turn = float4(grain.sample(tiled, turned(m, 0.9) / 3.9));
    float4 mid = float4(grain.sample(tiledPlain, turned(m, 0.4) / 19));
    float4 wide = float4(grain.sample(tiledPlain, m / 137));
    float blade = near.r * 0.62 + turn.r * 0.38;
    float3 light = float3(params.material_constants().base_color_tint());
    float3 colour = mix(given.xyz, light, saturate((blade - 0.18) * 1.7));
    colour *= 0.7 + mid.g * 0.6;
    // Dry and worn patches, clover, the mower's lanes far off.
    float dry = smoothstep(0.5, 0.74, wide.b * 0.62 + mid.b * 0.42);
    colour = mix(colour, float3(0.27, 0.215, 0.095) * (0.45 + blade), dry * 0.42);
    float lush = smoothstep(0.52, 0.72, wide.g * 0.6 + mid.g * 0.42);
    colour = mix(colour, colour * float3(0.62, 0.86, 0.55), lush * 0.6);
    float rough = 0.95;
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / 1.15).rgb), 0.75);
    soak(colour, rough, normal, given.w * 0.4, 0);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.12h);
    params.surface().set_ambient_occlusion(half(0.55 + near.a * 0.45));
    params.surface().set_normal(normal);
}

/// Loose ground (gravel, the desert's sand), on the world's own grid. The tint: its colour; the
/// custom value's x: metres a repeat of its grain, y: how much it drifts in ripples.
[[visible]] void looseSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    float4 given = params.uniforms().custom_parameter();
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / given.x));
    float4 mid = float4(grain.sample(tiledPlain, turned(m, 0.7) / 9.7));
    float4 wide = float4(grain.sample(tiledPlain, m / 71));
    float3 tint = float3(params.material_constants().base_color_tint());
    float3 colour = tint * (0.45 + near.r * 0.95) * (0.82 + wide.g * 0.36);
    colour *= mix(float3(1), float3(1.05, 0.96, 0.84), mid.g);
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / given.x).rgb), 1.0);
    normal.xy += given.y * (float2(mid.b, wide.b) - 0.5) * 0.5;
    float rough = 0.95;
    soak(colour, rough, normal, given.w * 0.6, 1 - near.a);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.2h);
    params.surface().set_ambient_occlusion(half(0.5 + near.a * 0.5));
    params.surface().set_normal(normalize(normal));
}

/// A town's ground, on the world's own grid: stone slabs in staggered rows, or (custom value's x 0)
/// asphalt; patched, stained and worn. Custom value: x, a slab's side (m). The tint: its tone.
[[visible]] void pavingSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    float4 given = params.uniforms().custom_parameter();
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.7));
    float4 mid = float4(grain.sample(tiledPlain, turned(m, 0.5) / 7.3));
    float4 wide = float4(grain.sample(tiledPlain, m / 53));
    float3 colour = float3(params.material_constants().base_color_tint()) * (0.66 + near.r * 0.62) * (0.8 + wide.g * 0.4);
    float rough = 0.88;
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / 1.7).rgb), 0.6);
    float pixel = max(fwidth(m.x), fwidth(m.y));
    if (given.x > 0) {
        float2 q = m / given.x;
        q.x += 0.5 * fmod(abs(floor(q.y)), 2.0);
        float2 at = (fract(q) - 0.5) * given.x;
        float edge = given.x / 2 - max(abs(at.x), abs(at.y));
        float fine = 1 - smoothstep(0.02, 0.2, pixel);
        float2 slab = floor(q);
        colour *= 1 + (chance(slab) - 0.5) * 0.24 * fine;
        colour *= mix(float3(1), float3(1.05, 0.98, 0.9), chance(slab + 31) * fine);
        colour *= 1 - (1 - smoothstep(0.004, 0.012 + pixel, edge)) * 0.5 * fine;
        rough -= chance(slab + 7) * 0.12;
    } else {
        // Trenches dug and filled again, a tone apart.
        float2 cell = floor(turned(m, 0.02) / float2(9, 23));
        colour *= 1 + (step(chance(cell), 0.2) * (chance(cell + 5) - 0.5)) * 0.5;
    }
    float stain = smoothstep(0.55, 0.85, mid.b * 0.6 + wide.b * 0.4);
    colour *= 1 - stain * 0.35;
    soak(colour, rough, normal, given.w, 1 - near.a);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.3h);
    params.surface().set_ambient_occlusion(half(0.7 + near.a * 0.3));
    params.surface().set_normal(normal);
}

/// The road's shoulder: dust and torn turf thrown over the grass, thinning out. U: 0 at the asphalt
/// … 1, V: metres along the lap / 8. The tint: its dust.
[[visible]] void vergeSurface(realitykit::surface_parameters params) {
    float2 uv = params.geometry().uv0();
    float2 m = params.geometry().world_position().xz;
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.3));
    float reach = 0.1 + pow(float(grain.sample(tiledPlain, float2(0.31, uv.y / 3.1)).g), 2.0) * 0.9 + (float(grain.sample(tiledPlain, float2(0.77, uv.y / 0.6)).b) - 0.5) * 0.14;
    float3 colour = float3(params.material_constants().base_color_tint()) * (0.35 + near.r * 0.65);
    // Thinning out: the soil first shows between the blades, then only here and there.
    float cover = 1 - smoothstep(reach * 0.3, reach, uv.x);
    cover = smoothstep(0.0, 0.3, cover - 0.75 * near.a * (1 - cover));
    if (cover < 0.02) discard_fragment();
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(0.95h);
    // No shine: a see-through surface keeps it where it is not.
    params.surface().set_specular(0.0h);
    params.surface().set_opacity(half(saturate(cover) * 0.92));
    params.surface().set_normal(unpacked(float3(params.textures().normal().sample(tiled, m / 1.3).rgb), 0.8));
}

/// A concrete barrier. U: metres along it, V: metres up it. Custom value: metres between its
/// joints, the height of a painted band on top (m; 0: none), its height (m). The tint: its concrete;
/// the emissive colour: the band's.
[[visible]] void barrierSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().uv0();
    float4 given = params.uniforms().custom_parameter();
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 1.4));
    float4 wide = float4(grain.sample(tiledPlain, m / float2(9, 3.1)));
    float piece = floor(m.x / given.x);
    float at = fract(m.x / given.x) * given.x;
    float joint = 1 - smoothstep(0.012, 0.03, min(at, given.x - at));
    float3 colour = float3(params.material_constants().base_color_tint()) * (0.55 + near.r * 0.9) * (0.88 + 0.2 * chance(float2(piece, 1)));
    if (given.y > 0 && m.y > given.z - given.y) {
        float3 band = float3(params.material_constants().emissive_color());
        colour = mix(band * (0.8 + near.r * 0.35), colour, smoothstep(0.66, 0.8, wide.b * 0.5 + near.g * 0.5) * 0.7);
    }
    // Rain's dark runs down from the top, dirt splashed up from the foot, tyres' scuffs.
    float runs = smoothstep(0.5, 0.8, float(grain.sample(tiledPlain, float2(m.x / 2.3, m.y / 23)).b)) * smoothstep(0.1, given.z, m.y);
    colour *= 1 - runs * 0.34;
    float splash = smoothstep(0.42, 0.0, m.y + (wide.g - 0.5) * 0.3);
    colour = mix(colour, float3(0.1, 0.085, 0.065), splash * 0.55);
    float scuffed = chance(float2(piece, 9));
    if (scuffed < 0.22) {
        float slant = (at - given.x * 0.5) * 0.05;
        float scuff = smoothstep(0.1, 0.03, abs(m.y - 0.36 - slant - scuffed)) * smoothstep(0.35, 0.65, float(grain.sample(tiledPlain, m / float2(3.7, 0.5)).b));
        colour = mix(colour, float3(0.02), scuff * 0.8);
    }
    colour *= 1 - joint * 0.75;
    float rough = 0.86;
    float3 normal = unpacked(float3(params.textures().normal().sample(tiled, m / 1.4).rgb), 0.5);
    soak(colour, rough, normal, params.uniforms().custom_parameter().w * 0.6, 0);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(half(rough));
    params.surface().set_specular(0.3h);
    params.surface().set_normal(normal);
}

/// A printed board on a barrier, a little dirty. The custom texture: its print.
[[visible]] void boardSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    auto grain = params.textures().base_color();
    float up = fract(params.geometry().uv0().y * 4);
    float3 colour = float3(params.textures().custom().sample(tiled, params.geometry().uv0()).rgb) * 0.8;
    float dirt = smoothstep(0.45, 0.9, float(grain.sample(tiledPlain, float2(m.x + m.y, up) / 3.1).b)) * 0.35 + smoothstep(0.7, 1.0, up) * 0.3;
    params.surface().set_base_color(half3(mix(colour, float3(0.09, 0.08, 0.065), dirt)));
    params.surface().set_emissive_color(half3(colour * (1 - dirt) * params.uniforms().custom_parameter().x));
    params.surface().set_roughness(half(0.5 + dirt * 0.35));
    params.surface().set_specular(0.4h);
}

/// Galvanised steel (rails, posts). U: metres along it, V: metres round its profile.
[[visible]] void steelSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().uv0();
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 0.9));
    float4 wide = float4(grain.sample(tiledPlain, m / float2(6.1, 2.3)));
    float piece = floor(m.x / 4);
    float3 colour = float3(params.material_constants().base_color_tint()) * (0.72 + near.g * 0.34) * (0.86 + 0.24 * chance(float2(piece, 4)));
    float lap = 1 - smoothstep(0.004, 0.014, abs(m.x - piece * 4 - 0.02));
    float dirt = smoothstep(0.45, 0.8, wide.b);
    float rust = smoothstep(0.66, 0.84, wide.g * 0.55 + near.b * 0.5) * 0.6;
    colour = mix(colour, float3(0.13, 0.1, 0.075), dirt * 0.4);
    colour = mix(colour, float3(0.2, 0.075, 0.03), rust);
    colour *= 1 - lap * 0.7;
    params.surface().set_base_color(half3(colour));
    params.surface().set_metallic(half(0.75 * (1 - rust) * (1 - dirt * 0.5)));
    params.surface().set_roughness(half(0.42 + near.b * 0.22 + rust * 0.3 + dirt * 0.2));
}

/// Leaves, needles, fronds on their cards: the custom texture is what is cut out. They keep their
/// share of the card far off (its coarser maps would thin them out), and the sun shines through them.
/// Custom value: towards the sun (xyz).
[[visible]] void foliageSurface(realitykit::surface_parameters params) {
    float2 uv = params.geometry().uv0();
    uv.y = 1 - uv.y;
    constexpr sampler card(filter::linear, mip_filter::linear, address::repeat, max_anisotropy(4));
    auto leaves = params.textures().base_color();
    auto cut = params.textures().custom();
    float2 texels = fwidth(uv) * float2(cut.get_width(), cut.get_height());
    float level = max(0.0, log2(max(texels.x, texels.y)));
    float solid = float(cut.sample(card, uv).r) * (1 + level * 0.28);
    if (solid < 0.42) discard_fragment();
    // Lit as one round crown, whichever side of a card is seen: its own normal, turned to the eye, and
    // the sky above.
    float3 out = params.geometry().normal();
    float3 eye = params.geometry().view_direction();
    if (dot(out, eye) < 0) out = -out;
    face(params, normalize(out * 0.7 + float3(0, 0.55, 0) + params.uniforms().custom_parameter().xyz * 0.25));
    float3 at = params.geometry().world_position();
    float each = float(chance(floor(at.xz / 6)));
    float3 colour = float3(leaves.sample(card, uv).rgb) * mix(float3(0.86, 0.94, 0.8), float3(1.12, 1.04, 0.95), each);
    float3 sun = params.uniforms().custom_parameter().xyz;
    float behind = pow(saturate(dot(-normalize(params.geometry().view_direction()), sun) * 0.5 + 0.5), 3.0);
    params.surface().set_base_color(half3(colour));
    params.surface().set_emissive_color(half3(colour * float3(0.9, 1.0, 0.35) * behind * 0.16 * length(sun)));
    params.surface().set_roughness(0.85h);
    params.surface().set_specular(0.12h);
}

/// The dense inside of a crown: its leaves, on the world's own grid, in each other's shade.
[[visible]] void thicketSurface(realitykit::surface_parameters params) {
    float3 at = params.geometry().world_position();
    auto leaves = params.textures().base_color();
    float3 n = abs(params.geometry().normal());
    float2 uv = n.y > 0.7 ? at.xz : n.x > n.z ? at.zy : at.xy;
    float3 colour = float3(leaves.sample(tiled, uv / 1.6).rgb) * float3(leaves.sample(tiled, uv.yx / 2.7).rgb) * 5;
    colour = mix(colour, float3(leaves.sample(tiled, uv / 1.6).rgb), 0.55);
    params.surface().set_base_color(half3(colour * 0.75));
    params.surface().set_roughness(0.95h);
    params.surface().set_specular(0.05h);
}

/// Leaves stirring in the wind: more the higher they are above the tree's foot (as far as the shader
/// knows: above the ground nearby), in gusts crossing the land.
[[visible]] void foliageSway(realitykit::geometry_parameters params) {
    float3 at = params.geometry().world_position();
    float t = params.uniforms().time();
    float gust = 0.55 + 0.45 * sin(t * 0.6 + dot(at.xz, float2(0.021, 0.013)));
    float3 sway = float3(sin(t * 1.3 + at.x * 0.31 + at.y * 0.4), 0.35 * sin(t * 2.1 + at.z * 0.5), cos(t * 1.1 + at.z * 0.27 + at.y * 0.3));
    float3 flutter = float3(sin(t * 5.1 + at.y * 3.1 + at.x * 2.0), sin(t * 4.3 + at.x * 2.7), sin(t * 4.7 + at.z * 2.9)) * 0.012;
    params.geometry().set_world_position_offset((sway * 0.035 + flutter) * gust);
}

/// A field of grass blades beside the road, bending in the wind; V: 0 at the foot … 1 at the tip.
/// The tint: its sunny tone; the custom value's xyz: its deep one.
[[visible]] void bladeSurface(realitykit::surface_parameters params) {
    float up = params.geometry().uv0().y;
    float each = params.geometry().uv0().x;
    float3 colour = mix(params.uniforms().custom_parameter().xyz * 0.7, float3(params.material_constants().base_color_tint()), up * 0.85 + 0.1);
    colour *= mix(float3(0.78, 0.9, 0.8), float3(1.3, 1.12, 0.85), each);
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(0.9h);
    params.surface().set_specular(0.12h);
    params.surface().set_ambient_occlusion(half(0.45 + up * 0.55));
    face(params, float3(0, 1, 0));
}

[[visible]] void bladeSway(realitykit::geometry_parameters params) {
    float up = params.geometry().uv0().y;
    float3 at = params.geometry().world_position();
    float t = params.uniforms().time();
    float wind = sin(t * 2.2 + at.x * 0.9 + at.z * 0.6) + 0.5 * sin(t * 5.3 + at.z * 2.1);
    // Shorter with distance, into the ground: none pops up at the last stretch shown.
    float away = length((params.uniforms().model_to_view() * params.uniforms().world_to_model() * float4(at, 1)).xyz);
    float sink = smoothstep(22.0, 42.0, away) * 0.1;
    params.geometry().set_world_position_offset(float3(0.022, 0, 0.014) * wind * up * up - float3(0, sink, 0));
}

/// A spectator, or a seat (`Crowd.swift`). U: which one, V: what of them (six rows of colours).
[[visible]] void fanSurface(realitykit::surface_parameters params) {
    constexpr sampler exact(filter::nearest);
    float2 who = float2(params.geometry().uv0().x, 1 - params.geometry().uv0().y);
    params.surface().set_base_color(half3(float3(params.textures().base_color().sample(exact, who).rgb) * 0.85));
    params.surface().set_roughness(who.y > 0.83 ? 0.55h : 0.9h);
    params.surface().set_specular(who.y > 0.83 ? 0.35h : 0.15h);
    // Legs and seats in each other's shade.
    params.surface().set_ambient_occlusion(who.y > 0.5 && who.y < 0.67 ? 0.6h : who.y > 0.83 ? 0.75h : 1.0h);
}

/// One in four bobs up and down, flags wave.
[[visible]] void fanSway(realitykit::geometry_parameters params) {
    float2 who = float2(params.geometry().uv0().x, 1 - params.geometry().uv0().y);
    if (who.y > 0.83) return;
    float3 at = params.geometry().world_position();
    float t = params.uniforms().time() + (at.x + at.z) * 0.13;
    float3 move = 0;
    if (fract(who.x * 13.7) > 0.74) move.y = max(0.0, sin(t * (3.5 + who.x * 2) + who.x * 50)) * 0.07;
    if (who.y > 0.67) move.xz += float2(0.05, 0.08) * sin(t * 6 + at.y * 5 + at.x * 3);
    params.geometry().set_world_position_offset(move);
}

/// Open water (lakes, the sea, basins) under a light wind. The tint: its depths.
[[visible]] void waterSurface(realitykit::surface_parameters params) {
    float2 m = params.geometry().world_position().xz;
    float t = params.uniforms().time();
    float3 eye = params.geometry().view_direction();
    float pixel = max(length(dfdx(m)), length(dfdy(m)));
    // Waves crossing each other, the short ones left out where they are finer than a pixel.
    float2 slope = 0;
    float length_ = 7.3, turn = 0.4;
    for (int i = 0; i < 9; i++) {
        float2 way = float2(cos(turn), sin(turn));
        float k = 2 * M_PI_F / length_;
        slope += way * cos(dot(m, way) * k + t * sqrt(9.8 * k) + i * 1.7) * 0.05 * (1 - smoothstep(0.2, 0.6, pixel / length_));
        length_ *= 0.71;
        turn += 2.4;
    }
    float gust = float(params.textures().base_color().sample(tiledPlain, m / 170 + t * 0.003).b);
    slope *= 0.55 + gust * 0.9;
    // Seen low, only the waves' near faces show: they mirror the sky higher up, not its bright rim.
    float low = 1 - saturate(eye.y);
    face(params, normalize(float3(slope.x, 1, slope.y) + float3(eye.x, 0, eye.z) * 0.42 * low * low));
    params.surface().set_base_color(half3(float3(params.material_constants().base_color_tint()) * (0.85 + gust * 0.3)));
    params.surface().set_roughness(half(0.1 + 0.16 * gust + 0.12 * smoothstep(0.02, 0.5, pixel)));
    params.surface().set_specular(0.5h);
}

/// Poured concrete (stands, pit buildings, their walls), from where it stands: its shuttering's
/// panels, their joints and tie holes, rain's runs. The tint: its tone.
[[visible]] void concreteSurface(realitykit::surface_parameters params) {
    float3 p = params.geometry().world_position();
    float3 n = abs(normalize(cross(dfdx(p), dfdy(p))));
    bool flat_ = n.y > 0.7;
    float2 m = flat_ ? p.xz : float2(n.x > n.z ? p.z : p.x, p.y);
    auto grain = params.textures().base_color();
    float4 near = float4(grain.sample(tiled, m / 2.1));
    float4 wide = float4(grain.sample(tiledPlain, m / float2(11, 7)));
    float2 panel = float2(2.4, 1.2);
    float2 cell = floor(m / panel), at = (fract(m / panel) - 0.5) * panel;
    float2 edge = panel / 2 - abs(at);
    float w = max(fwidth(m.x), fwidth(m.y));
    float fine = 1 - smoothstep(0.01, 0.06, w);
    float joint = (1 - smoothstep(0.004, 0.014 + w, min(edge.x, edge.y))) * fine;
    float hole = (1 - smoothstep(0.012, 0.02 + w, length(abs(at) - float2(0.8, 0.35)))) * fine;
    float3 colour = float3(params.material_constants().base_color_tint()) * (0.82 + near.r * 0.32) * (0.84 + wide.g * 0.32) * (0.93 + 0.12 * chance(cell));
    if (!flat_) {
        float runs = smoothstep(0.5, 0.85, float(grain.sample(tiledPlain, float2(m.x / 3.1, m.y / 31)).b));
        colour *= 1 - runs * 0.3;
        colour *= 1 - max(joint * 0.45, hole * 0.6);
    }
    params.surface().set_base_color(half3(colour));
    params.surface().set_roughness(0.86h);
    params.surface().set_specular(0.3h);
}

/// Mountains seen from afar: scrub in clumps (the tint: its tone), pale limestone where they are
/// steep and towards their crests, laid bare along its strata.
[[visible]] void hillSurface(realitykit::surface_parameters params) {
    float3 at = params.geometry().world_position();
    float3 n = normalize(params.geometry().normal());
    auto grain = params.textures().base_color();
    float4 wide = float4(grain.sample(tiledPlain, at.xz / 420));
    float4 near = float4(grain.sample(tiledPlain, at.xz / 67));
    float strata = float(grain.sample(tiledPlain, float2(dot(at.xz, float2(0.6, 0.8)) / 700, at.y / 55)).b);
    float bare = (1 - n.y) * 2.1 + (at.y - 260) / 900 + (wide.b - 0.5) * 0.9 + (strata - 0.5) * 0.5 + (near.g - 0.5) * 0.4;
    float3 scrub = float3(params.material_constants().base_color_tint()) * (0.55 + near.r * 0.9) * mix(float3(1), float3(1.5, 1.25, 0.9), wide.g);
    float3 rock = float3(0.36, 0.33, 0.285) * (0.6 + strata * 0.7) * (0.8 + near.r * 0.4);
    params.surface().set_base_color(half3(mix(scrub, rock, smoothstep(0.62, 0.95, bare))));
    params.surface().set_roughness(0.95h);
    params.surface().set_specular(0.1h);
}

/// A fountain's water in the light: streaks thrown up and falling, thinning to its edges, its top
/// and where it lands. UV: round it, up it. Custom value: how thick it is.
[[visible]] void spraySurface(realitykit::surface_parameters params) {
    float2 uv = params.geometry().uv0();
    float3 at = params.geometry().world_position();
    float t = params.uniforms().time();
    auto grain = params.textures().base_color();
    float3 n = normalize(params.geometry().normal());
    float3 eye = params.geometry().view_direction();
    float across = abs(dot(n, normalize(float3(eye.x, 0.0001, eye.z))));
    float streaks = float(grain.sample(tiledPlain, float2(uv.x * 0.7, at.y / 38 - t * 0.35)).b);
    float drops = float(grain.sample(tiledPlain, float2(uv.x * 2.0, at.y / 11 + t * 0.5)).g);
    float thick = across * across * (0.35 + 0.65 * smoothstep(0.3, 0.7, streaks)) * (0.6 + 0.7 * drops);
    thick *= smoothstep(1.0, 0.72, uv.y) * params.uniforms().custom_parameter().x;
    params.surface().set_base_color(half3(0));
    params.surface().set_emissive_color(half3(float3(0.86, 0.94, 1.0) * 1.3));
    params.surface().set_opacity(half(saturate(thick)));
    params.surface().set_roughness(1.0h);
    params.surface().set_specular(0.0h);
}

/// Smooth noise in space, 0…1.
static float cloud(float3 p) {
    float3 i = floor(p), f = fract(p);
    f = f * f * (3 - 2 * f);
    float2 k = float2(i.x + i.z * 157, i.y);
    float2 o = float2(1, 0);
    float low = mix(mix(chance(k), chance(k + o), f.x), mix(chance(k + o.yx), chance(k + o.xx), f.x), f.y);
    float high = mix(
        mix(chance(k + float2(157, 0)), chance(k + float2(158, 0)), f.x), mix(chance(k + float2(157, 1)), chance(k + float2(158, 1)), f.x), f.y);
    return mix(low, high, f.z);
}

static float clouds(float3 p) { return cloud(p) * 0.53 + cloud(p * 2.1 + 17) * 0.27 + cloud(p * 4.3 + 41) * 0.13 + cloud(p * 8.9 + 73) * 0.07; }

/// Las Vegas' Sphere: the Earth turning on its LEDs, then molten colours flowing over it, in turn.
/// UV: the direction from its middle (round, up).
[[visible]] void sphereSurface(realitykit::surface_parameters params) {
    float2 uv = params.geometry().uv0();
    float t = params.uniforms().time();
    float round = uv.x * 2 * M_PI_F, up = (uv.y - 0.5) * M_PI_F;
    float3 n = float3(cos(up) * cos(round), sin(up), cos(up) * sin(round));
    float spin = t * 0.08;
    float3 p = float3(turned(n.xz, spin), n.y).xzy;
    // Earth.
    float land = smoothstep(0.5, 0.56, clouds(p * 2.2 + 11));
    float dry = smoothstep(0.42, 0.6, clouds(p * 4.0 + 60));
    float3 ground = mix(float3(0.03, 0.2, 0.04), float3(0.42, 0.27, 0.09), dry);
    float3 earth = mix(float3(0.005, 0.05, 0.28), ground, land);
    earth = mix(earth, float3(0.75, 0.8, 0.85), smoothstep(0.78, 0.86, abs(p.y) + (clouds(p * 5) - 0.5) * 0.25));
    float3 drift = float3(turned(n.xz, spin * 1.35), n.y).xzy;
    earth = mix(earth, float3(0.85), smoothstep(0.52, 0.72, clouds(drift * float3(3.2, 5.5, 3.2) + 90)) * 0.85);
    // Molten colours.
    float3 flow = n * 1.6 + float3(0, t * 0.05, 0);
    float swirl = clouds(flow + 2.2 * clouds(flow * 1.4 + t * 0.03));
    float3 molten = mix(float3(0.45, 0.02, 0.35), float3(0.95, 0.28, 0.02), smoothstep(0.35, 0.5, swirl));
    molten = mix(molten, float3(0.02, 0.35, 0.75), smoothstep(0.52, 0.66, swirl));
    float turn = smoothstep(0.46, 0.54, fract(t / 60)) - smoothstep(0.96, 1.0, fract(t / 60));
    float3 colour = mix(earth, molten, turn);
    // Its pucks, told apart from near by.
    float2 cell = uv * float2(720, 360);
    float apart = 1 - smoothstep(0.25, 0.7, max(fwidth(cell.x), fwidth(cell.y)));
    float puck = 1 - smoothstep(0.3, 0.45, length(fract(cell) - 0.5));
    colour *= mix(1.0, puck * 1.9 + 0.1, apart);
    params.surface().set_base_color(half3(0));
    params.surface().set_emissive_color(half3(colour * 1.5));
    params.surface().set_roughness(0.6h);
    params.surface().set_specular(0.1h);
}

/// A puff in the air (`Mist`): its vertices' colour, as thick as its texture, thinner where it meets
/// the road (uv1's x: the road's height under it).
[[visible]] void mistSurface(realitykit::surface_parameters params) {
    auto g = params.geometry();
    float4 colour = float4(g.color());
    float shape = float(params.textures().base_color().sample(tiledPlain, g.uv0()).r);
    float above = g.world_position().y - g.uv1().x;
    params.surface().set_base_color(half3(0));
    params.surface().set_emissive_color(half3(colour.rgb));
    params.surface().set_opacity(half(colour.a * shape * smoothstep(-0.02, 0.45, above)));
}
