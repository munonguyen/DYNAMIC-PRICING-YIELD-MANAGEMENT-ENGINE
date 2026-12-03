import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicUserProfile, PersonalUserProfile, ProfilePost, ProfileMediaKind, UpdateSocialProfile } from '@shared/types/socialProfile';
import { marketplaceApi } from '@shared/api/marketplaceApi';
export function useSocialProfile(userId: string, viewerId: string | null, onChanged?: (value: PersonalUserProfile) => void) {
  const { t } = useTranslation('socialProfile');
  const identity = `${userId}|${viewerId ?? ''}`;
  const [activeIdentity,setActiveIdentity] = useState(identity);
  const [profile,setProfile]=useState<PublicUserProfile|null>(null),[personal,setPersonal]=useState<PersonalUserProfile|null>(null);
  const [posts,setPosts]=useState<ProfilePost[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null),[totalPosts,setTotalPosts]=useState(0);
  const [loading,setLoading]=useState(true),[loadingPosts,setLoadingPosts]=useState(false),[saving,setSaving]=useState(false);
  const [busyMedia,setBusyMedia]=useState<ProfileMediaKind|null>(null),[error,setError]=useState<string|null>(null),[postsError,setPostsError]=useState<string|null>(null);
  const [revision,setRevision]=useState(0); const epoch=useRef(0),postBusy=useRef(false),writeBusy=useRef(false),mediaBusy=useRef(false),onChangedRef=useRef(onChanged);
  onChangedRef.current=onChanged;
  const loadPosts=useCallback(async(cursor:string|null,replace:boolean,expected:number)=>{
    if(postBusy.current)return;postBusy.current=true;setLoadingPosts(true);setPostsError(null);
    try{const page=await marketplaceApi.getUserProfilePosts(userId,cursor);if(epoch.current!==expected)return;
      setPosts(old=>replace?page.items:[...old,...page.items.filter(item=>!old.some(p=>p.id===item.id))]);setNextCursor(page.nextCursor);setTotalPosts(page.total);
    }catch(e){if(epoch.current===expected)setPostsError(e instanceof Error?e.message:t('loadFailed'));}
    finally{if(epoch.current===expected){postBusy.current=false;setLoadingPosts(false);}}
  },[userId,t]);
  useEffect(()=>{setActiveIdentity(identity);const expected=++epoch.current;postBusy.current=false;writeBusy.current=false;mediaBusy.current=false;setSaving(false);setBusyMedia(null);
    setProfile(null);setPersonal(null);setPosts([]);setNextCursor(null);setTotalPosts(0);setError(null);setLoading(true);
    const load=async()=>{try{const data=userId===viewerId?await marketplaceApi.getPersonalUserProfile():await marketplaceApi.getPublicUserProfile(userId);
      if(epoch.current!==expected)return;if(data.id!==userId)throw Error(t('sessionChanged'));setProfile(data);setPersonal(userId===viewerId?data as PersonalUserProfile:null);
    }catch(e){if(epoch.current===expected)setError(e instanceof Error?e.message:t('loadFailed'));}
    finally{if(epoch.current===expected)setLoading(false);}};
    void load();void loadPosts(null,true,expected);return()=>{epoch.current++;};
  },[userId,viewerId,identity,revision,loadPosts,t]);
  const apply=(value:PersonalUserProfile,expected:number)=>{if(epoch.current!==expected)return;if(value.id!==userId)throw Error(t('sessionChanged'));setProfile(value);setPersonal(value);onChangedRef.current?.(value);};
  const save=async(value:UpdateSocialProfile)=>{if(writeBusy.current||viewerId!==userId)throw Error(t('sessionChanged'));writeBusy.current=true;setSaving(true);setError(null);const expected=epoch.current;
    try{const result=await marketplaceApi.updateSocialProfile(value);apply(result,expected);}catch(e){if(epoch.current===expected)setError(e instanceof Error?e.message:t('errors.saveFailed'));throw e;}
    finally{if(epoch.current===expected){writeBusy.current=false;setSaving(false);}}};
  const media=async(kind:ProfileMediaKind,operation:()=>Promise<PersonalUserProfile>)=>{if(mediaBusy.current||viewerId!==userId)return;mediaBusy.current=true;setBusyMedia(kind);setError(null);const expected=epoch.current;
    try{const result=await operation();apply(result,expected);}catch(e){if(epoch.current===expected)setError(e instanceof Error?e.message:t('errors.mediaFailed'));throw e;}
    finally{if(epoch.current===expected){mediaBusy.current=false;setBusyMedia(null);}}};
  return {profile,personal,posts,nextCursor,totalPosts,loading:loading || activeIdentity!==identity,loadingPosts,saving,busyMedia,error,postsError,save,media,
    retry:()=>setRevision(x=>x+1),loadMore:()=>void loadPosts(nextCursor,false,epoch.current),retryPosts:()=>void loadPosts(null,true,epoch.current)};
}
