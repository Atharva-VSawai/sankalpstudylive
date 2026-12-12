import { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, FadeIn, Field, Loading, styles } from '../components/ui';
import type { Profile } from '../lib/types';

type PublicProfile = {
  profile: Pick<Profile,'username'|'displayName'|'examGoal'|'bio'|'totalMinutes'|'level'> & {
    sessionCount:number;
    userId:string;
    badges:{name:string;slug:string}[];
  };
  isBlocked:boolean;
  isFriend:boolean;
  friendStatus:string|null;
  isMe:boolean;
};

export default function Learner(){
  const c=useAppColors();
  const {username}=useLocalSearchParams<{username:string}>();
  const cache=useQueryClient();
  const [report,setReport]=useState<string>();
  const query=useQuery({
    queryKey:['learner',username],
    queryFn:()=>api.get<PublicProfile>('/profile/'+encodeURIComponent(username)),
  });
  const p=query.data?.profile;
  const action=useMutation({
    mutationFn:(kind:'request'|'block'|'unblock'|'report')=>{
      if(kind==='report')return api.post('/reports',{reportedUserId:p?.userId,reason:'other',detail:report?.trim()});
      if(kind==='request')return api.post('/friends',{username});
      return kind==='block'?api.post('/blocks',{username}):api.del('/blocks',{username});
    },
    onSuccess:async(_,kind)=>{
      if(kind==='report'){
        setReport(undefined);
        Alert.alert('Report submitted','A moderator can now review your report.');
        return;
      }
      await Promise.all(['learner','friends','friends-online','learner-search'].map(key=>cache.invalidateQueries({queryKey:[key]})));
    },
    onError:e=>Alert.alert('Could not complete action',e.message),
  });
  if(query.isLoading)return <Loading/>;
  return <ScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:c.canvas}} contentContainerStyle={styles.content}>
    <Button title="Back" variant="ghost" onPress={()=>router.back()}/>
    {p && query.data ? <FadeIn>
      <Card style={{backgroundColor:c.hero,gap:10,padding:22}}>
        <Text style={{color:c.heroAccent}}>@{p.username} · Level {p.level}</Text>
        <Text style={[styles.title,{color:c.heroInk}]}>{p.displayName}</Text>
        {!!p.examGoal && <Text style={{color:c.heroInk}}>{p.examGoal}</Text>}
        {!!p.bio && <Text style={[styles.body,{color:c.heroMuted}]}>{p.bio}</Text>}
        <Text style={{color:c.heroMuted}}>{p.totalMinutes} min · {p.sessionCount} sessions</Text>
      </Card>
      {!query.data.isMe && <Card style={{gap:10}}>
        {query.data.isBlocked?<Button title="Unblock" loading={action.isPending} onPress={()=>action.mutate('unblock')}/>:
          query.data.isFriend||query.data.friendStatus==='pending'?<Button title={query.data.isFriend?'Study friends':'Request pending · view friends'} variant="secondary" onPress={()=>router.navigate('/friends')}/>:
          <Button title="Send friend request" loading={action.isPending} onPress={()=>action.mutate('request')}/>}
        {!query.data.isBlocked && <Button title="Block learner" variant="ghost" disabled={action.isPending} onPress={()=>Alert.alert('Block this learner?','This will also remove any friendship or pending request.',[{text:'Cancel'},{text:'Block',style:'destructive',onPress:()=>action.mutate('block')}])}/>}
        <Button title={report===undefined?'Report a problem':'Cancel report'} variant="ghost" onPress={()=>setReport(report===undefined?'':undefined)}/>
        {report!==undefined&&<>
          <Field label="What happened?" multiline maxLength={1000} value={report} onChangeText={setReport}/>
          <Button title="Submit report" loading={action.isPending} disabled={!report.trim()} onPress={()=>action.mutate('report')}/>
        </>}
      </Card>}
      {p.badges.map(b=><Card key={b.slug}><Text style={{color:c.ink}}>{b.name}</Text></Card>)}
    </FadeIn>:<Button title="Retry profile" onPress={()=>void query.refetch()}/>}
  </ScrollView>;
}
