import { createContext, forwardRef, useContext, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, TouchableOpacity, View, type ViewProps } from 'react-native';
import { Circle, G, Path, Rect } from 'react-native-svg';
import { equippedUITheme, uiThemeColor, uiThemeStyle, type UITheme } from '@/lib/ui-theme';
import { useShop } from '@/store/shop-context';

const ThemeContext = createContext<UITheme>('original');
export function useUIThemeStyle<T extends object>(style:T):T { return uiThemeStyle(style,useContext(ThemeContext)); }
export function UIThemeProvider({children}:{children:ReactNode}) {
  const {activeEffects} = useShop();
  return <ThemeContext.Provider value={equippedUITheme(activeEffects)}>{children}</ThemeContext.Provider>;
}
export const UIThemeView = forwardRef<View, ViewProps>(function UIThemeView({style,...props},ref) {
  const theme=useContext(ThemeContext);
  return <View ref={ref} {...props} style={uiThemeStyle(StyleSheet.flatten(style)??{},theme)}/>;
});
export const UIThemePressable = forwardRef<ComponentRef<typeof Pressable>, ComponentProps<typeof Pressable>>(function UIThemePressable({style,...props},ref) {
  const theme=useContext(ThemeContext);
  return <Pressable ref={ref} {...props} style={state=>uiThemeStyle(StyleSheet.flatten(typeof style==='function'?style(state):style)??{},theme)}/>;
});
export const UIThemeTouchableOpacity = forwardRef<ComponentRef<typeof TouchableOpacity>, ComponentProps<typeof TouchableOpacity>>(function UIThemeTouchableOpacity({style,...props},ref) {
  const theme=useContext(ThemeContext);
  return <TouchableOpacity ref={ref} {...props} style={uiThemeStyle(StyleSheet.flatten(style)??{},theme)}/>;
});
function colors<P extends {fill?: unknown;stroke?: unknown}>(props:P,theme:UITheme):P {
  return {...props,fill:uiThemeColor(props.fill,theme),stroke:uiThemeColor(props.stroke,theme)};
}
export function UIThemePath(props:ComponentProps<typeof Path>) {return <Path {...colors(props,useContext(ThemeContext))}/>;}
export function UIThemeRect(props:ComponentProps<typeof Rect>) {return <Rect {...colors(props,useContext(ThemeContext))}/>;}
export function UIThemeCircle(props:ComponentProps<typeof Circle>) {return <Circle {...colors(props,useContext(ThemeContext))}/>;}
export function UIThemeG(props:ComponentProps<typeof G>) {return <G {...colors(props,useContext(ThemeContext))}/>;}

export const UIThemeAnimatedView = forwardRef<ComponentRef<typeof Animated.View>, ComponentProps<typeof Animated.View>>(function UIThemeAnimatedView({style,...props},ref) {
  const theme=useContext(ThemeContext);
  return <Animated.View ref={ref} {...props} style={uiThemeStyle(StyleSheet.flatten(style)??{},theme)}/>;
});
