// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    files: ['src/components/universe-scene.tsx', 'src/components/archive-galaxy-scene.tsx', 'src/components/archive-galaxy-disk.tsx', 'src/components/archive-planet-light.tsx'],
    rules: {
      // These props belong to the Three.js renderer, rather than DOM elements.
      'react/no-unknown-property': ['warn', {
        ignore: ['position', 'rotation', 'args', 'uniforms', 'vertexShader', 'fragmentShader',
          'transparent', 'depthWrite', 'toneMapped', 'emissive', 'scale', 'defines', 'visible',
          'emissiveIntensity', 'roughness', 'intensity', 'attach', 'opacity', 'raycast', 'renderOrder', 'frustumCulled', 'instanceCount'],
      }],
    },
  },
]);
