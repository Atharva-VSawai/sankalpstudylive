import { Alert, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, FadeIn, styles } from './ui';

type Weekly={thisTotal:number; lastTotal:number; thisWeek:{date:string; day:string; minutes:number}[]};
export function Week({freezes, frozen}:{freezes?:number; frozen:boolean}){
  const c=useAppColors();
  const cache=useQueryClient();
  const {data,isError,refetch}=useQuery({queryKey:['weekly'],queryFn:()=>api.get<Weekly>('/study/weekly')});
  const freeze=useMutation({
    mutationFn:()=>api.post('/study/streak/freeze'),
    onSuccess:()=>cache.invalidateQueries({queryKey:['streak']}),
    onError:e=>Alert.alert('Streak freeze',e.message),
  });
  if(isError)return <Button title="Retry weekly progress" onPress={()=>void refetch()}/>;
  if(!data)return null;
  const max=Math.max(1,...data.thisWeek.map(d=>d.minutes));
  return <FadeIn><Card style={{gap:12}}>
    <Text style={{color:c.ink,fontSize:18,fontWeight:'700'}}>This week · {data.thisTotal} min</Text>
    <View style={styles.row}>
      {data.thisWeek.map(d=><View key={d.date} accessible accessibilityLabel={d.day+', '+d.minutes+' minutes'} style={{flex:1,alignItems:'center',gap:5}}>
        <Text style={{fontSize:11,color:c.muted}}>{d.minutes}</Text>
        <View style={{backgroundColor:c.tint,height:68,width:18,borderRadius:9,justifyContent:'flex-end'}}>
          <View style={{height:68*d.minutes/max,borderRadius:9,backgroundColor:c.accent}}/>
        </View>
        <Text style={{fontSize:12,color:c.muted}}>{d.day.slice(0,3)}</Text>
      </View>)}
    </View>
    <Text style={[styles.body,{color:c.muted}]}>Last week · {data.lastTotal} min</Text>
    {frozen?<Text style={{color:c.accent}}>Streak protected today</Text>:!!freezes&&<Button variant="secondary" loading={freeze.isPending} title={'Protect streak · '+freezes+' freezes left'} onPress={()=>Alert.alert('Use a streak freeze?', 'Spend one freeze to protect your streak today.',[{text:'Cancel'},{text:'Use freeze',onPress:()=>freeze.mutate()}])}/>}
  </Card></FadeIn>;
}
