import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight } from 'lucide-react-native';
import { api } from '../../lib/api';
import type { Community } from '../../lib/types';
import { Button, Card, Empty, FadeIn, Field, Loading, styles } from '../../components/ui';
import { useAppColors } from '../../lib/theme';

export default function Communities(){
  const c=useAppColors();
  const {top}=useSafeAreaInsets();
  const [term,setTerm]=useState('');
  const q=useQuery({queryKey:['communities'],queryFn:()=>api.get<{communities:(Community & {liveRooms:number})[]}>('/communities')});
  const data=q.data?.communities.filter(g=>(g.name+' '+g.examGoal+' '+g.description).toLowerCase().includes(term.trim().toLowerCase()));
  return <FlatList style={{backgroundColor:c.canvas}} contentContainerStyle={[styles.content,{paddingTop:top+22}]} data={data}
    keyboardShouldPersistTaps="handled" keyExtractor={g=>g.id} onRefresh={()=>void q.refetch()} refreshing={q.isRefetching}
    ListHeaderComponent={<>
      <Text style={[styles.title,{color:c.ink}]}>Exam groups</Text>
      <Text style={[styles.subtitle,{color:c.muted,marginVertical:12}]}>Find study partners and upcoming sessions.</Text>
      <Field value={term} onChangeText={setTerm} placeholder="Search exams and subjects" accessibilityLabel="Search groups"/>
    </>}
    ListEmptyComponent={q.isLoading?<Loading/>:q.isError?<Button title="Retry groups" onPress={()=>void q.refetch()}/>:<Empty title="No matching groups" body="Try a different exam or subject."/>}
    renderItem={({item:g,index})=><Pressable accessibilityRole="button" onPress={()=>router.push('/community/'+g.slug)}>
      <FadeIn delay={Math.min(index,5)*45}>
        <Card style={{gap:8}}>
          <View style={[styles.row,{gap:10}]}>
            <Text style={[styles.chip,{fontWeight:'800',color:c.accentStrong,backgroundColor:c.tint}]}>{g.examGoal || g.slug.toUpperCase()}</Text>
            <Text style={{flex:1,color:c.muted}}>{g.memberCount} members{g.liveRooms?' · '+g.liveRooms+' live':''}</Text>
            <ChevronRight size={18} color={c.muted}/>
          </View>
          <Text style={{color:c.ink,fontSize:18,fontWeight:'700'}}>{g.name}</Text>
          <Text numberOfLines={2} style={[styles.body,{color:c.muted}]}>{g.description}</Text>
        </Card>
      </FadeIn>
    </Pressable>}/>;
}
