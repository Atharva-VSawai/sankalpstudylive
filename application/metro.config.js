const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Leave memory for Gradle and the Android emulator on development machines.
config.maxWorkers = 3;
module.exports = config;
