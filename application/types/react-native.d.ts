declare module 'react-native' {
  export { AccessibilityInfo } from 'react-native/Libraries/Components/AccessibilityInfo/AccessibilityInfo';
  export { Animated } from 'react-native/Libraries/Animated/Animated';
  export { Easing } from 'react-native/Libraries/Animated/Easing';
  export const ActivityIndicator: any; export const Alert: any; export const Image: any; export const KeyboardAvoidingView: any; export const Platform: any; export const Pressable: any; export const ScrollView: any; export const StyleSheet: any; export const Text: any; export const TextInput: any; export const View: any;
  export type StyleProp<T> = T | T[] | null | undefined; export type ViewStyle = Record<string, unknown>; export type TextInputProps = Record<string, any>;
  export const AppState: typeof import('react-native/Libraries/AppState/AppState').default;
  export function useColorScheme(): 'light' | 'dark' | null;
}
