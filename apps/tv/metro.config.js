// Metro для приложения на ТВ.
//
// В монорепозитории два React Native: обычный у телефона (apps/mobile) и форк react-native-tvos у ТВ
// (лежит в apps/tv/node_modules/react-native). Пакеты из корневого node_modules (expo-video, expo-image…)
// иначе подхватили бы телефонный react-native, поэтому все импорты react-native на Android/iOS
// направляем в копию ТВ. Для веба (Samsung Tizen, LG webOS) react-native подменяет react-native-web, как обычно.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const fromTvApp = path.join(__dirname, 'index.ts');

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (
    platform !== 'web' &&
    (moduleName === 'react-native' || moduleName.startsWith('react-native/'))
  ) {
    // Резолвим так, будто импорт сделан из самого apps/tv: тогда находится его node_modules/react-native
    // (с учётом поля exports у пакета).
    return resolve({ ...context, originModulePath: fromTvApp }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
