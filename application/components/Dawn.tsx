import { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useReducedMotion } from '../lib/motion';

export function Dawn(){
  const reduced=useReducedMotion();
  const [rise]=useState(()=>new Animated.Value(0));
  useEffect(()=>{
    if(reduced) return;
    const animation=Animated.timing(rise,{toValue:1,duration:1100,easing:Easing.out(Easing.cubic),useNativeDriver:true});
    animation.start();
    return ()=>animation.stop();
  },[reduced,rise]);
  return <View pointerEvents="none" style={{position:'absolute',right:0,top:0,bottom:0,width:'46%'}}>
    <Animated.View style={{position:'absolute',right:16,top:15,transform:[{translateY:reduced?0:rise.interpolate({inputRange:[0,1],outputRange:[55,0]})}]}}>
      <Svg width={114} height={114} viewBox="0 0 114 114">
        <Circle cx={57} cy={57} r={56} stroke="#767CC0" fill="none"/>
        <Circle cx={57} cy={57} r={43} fill="#57589D"/>
        <Circle cx={57} cy={57} r={32} fill="#FFD59A"/>
      </Svg>
    </Animated.View>
    <Svg width="100%" height="100%" viewBox="0 0 180 190" preserveAspectRatio="none">
      <Path fill="#8688E4" d="M0 140L62 83L80 97L135 61L180 92V190H0Z"/>
      <Path fill="#5258AF" d="M0 157L66 104L102 116L180 75V190H0Z"/>
      <Path fill="#333972" d="M0 172Q60 118 112 131L180 100V190H0Z"/>
      <Path fill="#242854" d="M0 100Q58 151 180 147V190H0Z"/>
      <Path stroke="#FFF4D9" strokeWidth={1.6} fill="none" d="M10 44q6 0 8 5q2-5 8-5M28 31q5 0 7 4q2-4 7-4"/>
    </Svg>
  </View>;
}
