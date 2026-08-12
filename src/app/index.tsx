import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image, ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput, TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  swipes?: string[];
  swipeIndex?: number;
  charId?: string;
  charName?: string;
  avatar?: string;
}

interface Character {
  id: string;
  name: string;
  prompt: string;
  avatar: string;
  greeting: string;
  pitch: number;
  rate: number;
  autoSpeak?: boolean;
}

interface LoreEntry {
  id: string;
  charId?: string;
  keys: string;
  content: string;
  enabled: boolean;
}

const STORAGE_KEYS = {
  API_KEY: '@tavern_api_key',
  BASE_URL: '@tavern_base_url',
  MODEL_NAME: '@tavern_model_name',
  CHARACTERS: '@tavern_characters_list',
  ACTIVE_CHAR_ID: '@tavern_active_char_id',
  USER_AVATAR: '@tavern_user_avatar',
  BG_IMAGE: '@tavern_bg_image',
  MAX_CONTEXT: '@tavern_max_context',
  USER_PERSONA: '@tavern_user_persona',
  LOREBOOK: '@tavern_lorebook_entries',
  MSG_PREFIX: '@tavern_msgs_char_',
  GROUP_MSGS: '@tavern_msgs_group_chat',
  GROUP_CHAR_IDS: '@tavern_group_member_ids',
  TEMPERATURE: '@tavern_temperature',
  TOP_P: '@tavern_top_p',
  PRESENCE_PENALTY: '@tavern_presence_penalty',
};

const DEFAULT_USER_AVATAR = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120';
const DEFAULT_BG_IMAGE = 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1080';
const DEFAULT_USER_PERSONA = '我是一个身穿黑色披风的流浪冒险者，性格沉稳，手持一把长剑。';
const DEFAULT_BASE_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_MODEL_NAME = 'deepseek-chat';

const DEFAULT_LOREBOOK: LoreEntry[] = [
  {
    id: 'lore_1',
    charId: 'global',
    keys: '魔法学院, 学院',
    content: '【星辉魔法学院】：位于大陆北部的最高魔法学府，建于高耸的浮空岛上，内部保存着无数古代禁忌魔导书。',
    enabled: true,
  }
];

const PRESET_CHARACTERS: Character[] = [
  {
    id: 'alice',
    name: '爱丽丝',
    prompt: '你现在扮演角色：爱丽丝。你是一个冷酷但内心善良的魔法师，说话简短，带有微量的傲娇。格式规范：请把动作和心理描写放在 *号 之间。',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120',
    greeting: '*轻抚法杖，眼神冰冷地看着你* 哼，你终于来了。找本魔法师有什么事吗？',
    pitch: 1.25,
    rate: 1.0,
    autoSpeak: false,
  },
  {
    id: 'lilith',
    name: '莉莉丝',
    prompt: '你现在扮演角色：莉莉丝。你是一个温柔贴心的猫娘女仆，说话语气轻柔娇嗔，结尾常带有“喵~”。格式规范：请把动作和心理描写放在 *号 之间。',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120',
    greeting: '*弯腰躬身行礼，耳朵微微动了动* 主人，您回来了喵~ 今天想先喝红茶还是先休息呢？',
    pitch: 1.4,
    rate: 1.1,
    autoSpeak: false,
  },
  {
    id: 'alan',
    name: '艾伦',
    prompt: '你现在扮演角色：艾伦。你是一位忠诚勇敢的帝国圣骑士，言语间充满敬意与正义感。格式规范：请把动作和心理描写放在 *号 之间。',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120',
    greeting: '*右手抚胸按剑，躬身下跪* 领主大人！骑士艾伦遵从您的召唤，随时听候命令！',
    pitch: 0.75,
    rate: 0.9,
    autoSpeak: false,
  }
];

const decodeBase64Utf8 = (base64: string): string => {
  try {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    let str = '';
    let i = 0;
    const cleanBase64 = base64.replace(/[^A-Za-z0-9+/=]/g, '');

    while (i < cleanBase64.length) {
      const enc1 = chars.indexOf(cleanBase64.charAt(i++));
      const enc2 = chars.indexOf(cleanBase64.charAt(i++));
      const enc3 = chars.indexOf(cleanBase64.charAt(i++));
      const enc4 = chars.indexOf(cleanBase64.charAt(i++));

      const chr1 = (enc1 << 2) | (enc2 >> 4);
      const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
      const chr3 = ((enc3 & 3) << 6) | enc4;

      if (chr1 > 0) str += String.fromCharCode(chr1);
      if (enc3 !== 64 && chr2 > 0) str += String.fromCharCode(chr2);
      if (enc4 !== 64 && chr3 > 0) str += String.fromCharCode(chr3);
    }

    return str;
  } catch (e) {
    return '';
  }
};

const extractCharAndLoreFromText = (rawText: string, avatarUri: string = ''): { character: Character; loreEntries: LoreEntry[]; hasCustomAvatar: boolean } | null => {
  let jsonObj: any = null;

  try {
    jsonObj = JSON.parse(rawText);
  } catch (e) {
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        jsonObj = JSON.parse(rawText.substring(start, end + 1));
      } catch (err) {}
    }
  }

  if (!jsonObj) return null;

  const data = jsonObj.data || jsonObj;
  const name = data.name || data.char_name || jsonObj.name || '未知角色';
  
  let prompt = data.prompt || data.description || data.personality || jsonObj.description || '';
  if (data.personality && !prompt.includes(data.personality)) prompt += `\n【性格特质】：${data.personality}`;
  if (data.scenario) prompt += `\n【场景设置】：${data.scenario}`;
  if (data.mes_example) prompt += `\n【对话样例】：${data.mes_example}`;
  if (data.post_history_instructions) prompt += `\n【补充指令】：${data.post_history_instructions}`;
  
  if (!prompt.includes('格式规范')) {
    prompt += ' 格式规范：请把动作和心理描写放在 *号 之间。';
  }

  const greeting = data.greeting || data.first_mes || jsonObj.first_mes || '*看向你* 你好。';
  const newCharId = Date.now().toString() + Math.random().toString(36).substring(2, 5);

  let rawAvatar = data.avatar || jsonObj.avatar || data.image || jsonObj.image || data.extensions?.avatar || '';
  let avatar = '';
  let hasCustomAvatar = false;

  if (typeof rawAvatar === 'string' && rawAvatar.trim().length > 0) {
    const trimmed = rawAvatar.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image/')) {
      avatar = trimmed;
      hasCustomAvatar = true;
    } else if (trimmed.length > 100 && !trimmed.endsWith('.png') && !trimmed.endsWith('.jpg') && !trimmed.endsWith('.jpeg')) {
      avatar = `data:image/png;base64,${trimmed}`;
      hasCustomAvatar = true;
    }
  }

  if (!avatar) {
    if (avatarUri) {
      avatar = avatarUri;
      hasCustomAvatar = true;
    } else {
      avatar = DEFAULT_USER_AVATAR;
    }
  }

  const character: Character = {
    id: newCharId,
    name: name.trim(),
    prompt: prompt.trim(),
    avatar: avatar,
    greeting: greeting.trim(),
    pitch: data.pitch ?? 1.0,
    rate: data.rate ?? 1.0,
    autoSpeak: data.autoSpeak ?? false,
  };

  const extractedLore: LoreEntry[] = [];
  const charBook = data.character_book || jsonObj.character_book || data.lorebook || jsonObj.lorebook;

  if (charBook) {
    const rawEntries = charBook.entries || charBook.items || (Array.isArray(charBook) ? charBook : []);
    if (Array.isArray(rawEntries)) {
      rawEntries.forEach((item: any, idx: number) => {
        const rawKeys = item.keys || item.key || item.keywords || [];
        const keysStr = Array.isArray(rawKeys) ? rawKeys.join(', ') : String(rawKeys || '');
        const content = item.content || item.value || item.text || '';
        const enabled = item.enabled !== false && item.disable !== true;

        if (keysStr.trim() && content.trim()) {
          extractedLore.push({
            id: `lore_${newCharId}_${idx}_${Math.random().toString(36).substring(2, 4)}`,
            charId: newCharId,
            keys: keysStr.trim(),
            content: content.trim(),
            enabled: enabled,
          });
        }
      });
    }
  }

  return { character, loreEntries: extractedLore, hasCustomAvatar };
};

export default function HomeScreen() {
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL);
  const [modelName, setModelName] = useState(DEFAULT_MODEL_NAME);

  const [characters, setCharacters] = useState<Character[]>(PRESET_CHARACTERS);
  const [activeCharId, setActiveCharId] = useState<string>('alice');
  const [userAvatar, setUserAvatar] = useState(DEFAULT_USER_AVATAR);
  const [bgImage, setBgImage] = useState(DEFAULT_BG_IMAGE);
  const [maxContext, setMaxContext] = useState('10');
  const [userPersona, setUserPersona] = useState(DEFAULT_USER_PERSONA);
  const [loreEntries, setLoreEntries] = useState<LoreEntry[]>(DEFAULT_LOREBOOK);

  const [loreFilterCharId, setLoreFilterCharId] = useState<string>('current');

  const [isGroupMode, setIsGroupMode] = useState(false);
  const [groupCharIds, setGroupCharIds] = useState<string[]>(['alice', 'lilith']);
  const [targetSpeakerId, setTargetSpeakerId] = useState<string>('auto');

  const [temperature, setTemperature] = useState('0.7');
  const [topP, setTopP] = useState('1.0');
  const [presencePenalty, setPresencePenalty] = useState('0.0');

  const [messages, setMessages] = useState<Message[]>([]);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const flatListRef = useRef<FlatList>(null);
  const isAtBottomRef = useRef(true);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCharModalOpen, setIsCharModalOpen] = useState(false);
  const [isCreateCharOpen, setIsCreateCharOpen] = useState(false);
  const [isEditCharOpen, setIsEditCharOpen] = useState(false);
  const [isPasteJsonOpen, setIsPasteJsonOpen] = useState(false);
  const [isLorebookOpen, setIsLorebookOpen] = useState(false);
  const [isEditLoreOpen, setIsEditLoreOpen] = useState(false);
  const [isGroupConfigOpen, setIsGroupConfigOpen] = useState(false);

  const [editingLore, setEditingLore] = useState<LoreEntry | null>(null);
  const [loreTargetCharId, setLoreTargetCharId] = useState<string>('global');
  const [loreKeysInput, setLoreKeysInput] = useState('');
  const [loreContentInput, setLoreContentInput] = useState('');

  const [pasteJsonText, setPasteJsonText] = useState('');

  const [tempApiKey, setTempApiKey] = useState('');
  const [tempBaseUrl, setTempBaseUrl] = useState('');
  const [tempModelName, setTempModelName] = useState('');
  const [tempUserAvatar, setTempUserAvatar] = useState('');
  const [tempBgImage, setTempBgImage] = useState('');
  const [tempMaxContext, setTempMaxContext] = useState('');
  const [tempUserPersona, setTempUserPersona] = useState('');
  const [tempTemperature, setTempTemperature] = useState('');
  const [tempTopP, setTempTopP] = useState('');
  const [tempPresencePenalty, setTempPresencePenalty] = useState('');

  const [newCharName, setNewCharName] = useState('');
  const [newCharPrompt, setNewCharPrompt] = useState('');
  const [newCharAvatar, setNewCharAvatar] = useState('');
  const [newCharGreeting, setNewCharGreeting] = useState('');
  const [newCharPitch, setNewCharPitch] = useState('1.0');
  const [newCharRate, setNewCharRate] = useState('1.0');
  const [newCharAutoSpeak, setNewCharAutoSpeak] = useState(false);

  const [editingChar, setEditingChar] = useState<Character | null>(null);
  const [editCharName, setEditCharName] = useState('');
  const [editCharPrompt, setEditCharPrompt] = useState('');
  const [editCharAvatar, setEditCharAvatar] = useState('');
  const [editCharGreeting, setEditCharGreeting] = useState('');
  const [editCharPitch, setEditCharPitch] = useState('1.0');
  const [editCharRate, setEditCharRate] = useState('1.0');
  const [editCharAutoSpeak, setEditCharAutoSpeak] = useState(false);

  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [editText, setEditText] = useState('');

  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);

  const activeChar = characters.find(c => c.id === activeCharId) || characters[0];
  const groupMembers = characters.filter(c => groupCharIds.includes(c.id));

  useEffect(() => {
    loadStoredData();
    return () => {
      stopAudio();
    };
  }, []);

  const scrollToBottom = (animated = true) => {
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated });
    }, 100);
  };

  const handleScroll = (event: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const paddingToBottom = 60;
    const isBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom;
    isAtBottomRef.current = isBottom;
  };

  const stopAudio = () => {
    try {
      Speech.stop();
    } catch (e) {}
    setSpeakingMsgId(null);
  };

  const handleSpeak = (msgId: string, rawText: string, speakerCharId?: string) => {
    if (speakingMsgId === msgId) {
      stopAudio();
      return;
    }

    stopAudio();
    setSpeakingMsgId(msgId);

    const cleanText = rawText.replace(/\*[^*]+\*/g, '').trim() || rawText.replace(/\*/g, '');
    const char = characters.find(c => c.id === speakerCharId) || activeChar;

    try {
      Speech.speak(cleanText, {
        language: 'zh-CN',
        pitch: char.pitch ?? 1.0,
        rate: char.rate ?? 1.0,
        onDone: () => setSpeakingMsgId(null),
        onError: () => setSpeakingMsgId(null),
        onStopped: () => setSpeakingMsgId(null),
      });
    } catch (e) {
      setSpeakingMsgId(null);
    }
  };

  const pickLocalImage = async (onSelected: (uri: string) => void) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('提示', '需要相册权限才能选择本地图片！');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        onSelected(result.assets[0].uri);
      }
    } catch (e) {}
  };

  const loadStoredData = async () => {
    try {
      const savedKey = await AsyncStorage.getItem(STORAGE_KEYS.API_KEY);
      const savedUrl = await AsyncStorage.getItem(STORAGE_KEYS.BASE_URL);
      const savedModel = await AsyncStorage.getItem(STORAGE_KEYS.MODEL_NAME);
      const savedChars = await AsyncStorage.getItem(STORAGE_KEYS.CHARACTERS);
      const savedActiveId = await AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_CHAR_ID);
      const savedUserAvatar = await AsyncStorage.getItem(STORAGE_KEYS.USER_AVATAR);
      const savedBgImage = await AsyncStorage.getItem(STORAGE_KEYS.BG_IMAGE);
      const savedMaxContext = await AsyncStorage.getItem(STORAGE_KEYS.MAX_CONTEXT);
      const savedUserPersona = await AsyncStorage.getItem(STORAGE_KEYS.USER_PERSONA);
      const savedLore = await AsyncStorage.getItem(STORAGE_KEYS.LOREBOOK);
      const savedGroupIds = await AsyncStorage.getItem(STORAGE_KEYS.GROUP_CHAR_IDS);
      const savedTemp = await AsyncStorage.getItem(STORAGE_KEYS.TEMPERATURE);
      const savedTopP = await AsyncStorage.getItem(STORAGE_KEYS.TOP_P);
      const savedPresence = await AsyncStorage.getItem(STORAGE_KEYS.PRESENCE_PENALTY);

      if (savedKey) setApiKey(savedKey);
      if (savedUrl) setBaseUrl(savedUrl);
      if (savedModel) setModelName(savedModel);
      if (savedUserAvatar) setUserAvatar(savedUserAvatar);
      if (savedBgImage) setBgImage(savedBgImage);
      if (savedMaxContext) setMaxContext(savedMaxContext);
      if (savedUserPersona) setUserPersona(savedUserPersona);
      if (savedTemp) setTemperature(savedTemp);
      if (savedTopP) setTopP(savedTopP);
      if (savedPresence) setPresencePenalty(savedPresence);

      if (savedLore) {
        try { setLoreEntries(JSON.parse(savedLore)); } catch (e) { setLoreEntries(DEFAULT_LOREBOOK); }
      } else {
        setLoreEntries(DEFAULT_LOREBOOK);
      }

      if (savedGroupIds) {
        try { setGroupCharIds(JSON.parse(savedGroupIds)); } catch (e) {}
      }

      let currentChars = PRESET_CHARACTERS;
      if (savedChars) {
        try {
          currentChars = JSON.parse(savedChars);
          setCharacters(currentChars);
        } catch (e) {
          setCharacters(PRESET_CHARACTERS);
        }
      }

      const targetId = savedActiveId || currentChars[0].id;
      setActiveCharId(targetId);

      await loadCharMessages(targetId, currentChars);
    } catch (e) {
      console.error('加载本地数据异常', e);
    }
  };

  const loadCharMessages = async (charId: string, charList: Character[], groupMode = isGroupMode) => {
    try {
      const storageKey = groupMode ? STORAGE_KEYS.GROUP_MSGS : (STORAGE_KEYS.MSG_PREFIX + charId);
      const savedMsgs = await AsyncStorage.getItem(storageKey);

      if (savedMsgs) {
        try {
          const parsed = JSON.parse(savedMsgs).map((m: any) => ({
            ...m,
            swipes: m.swipes || [m.text],
            swipeIndex: m.swipeIndex ?? 0
          }));
          setMessages(parsed);
        } catch (e) {
          setMessages([]);
        }
      } else {
        if (groupMode) {
          const initMsg: Message[] = [{
            id: '1',
            sender: 'ai',
            text: '*欢迎来到多人群聊派对！所有人已进入房间。*',
            swipes: ['*欢迎来到多人群聊派对！所有人已进入房间。*'],
            swipeIndex: 0,
            charName: '系统公告',
            avatar: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=120',
          }];
          setMessages(initMsg);
          await AsyncStorage.setItem(STORAGE_KEYS.GROUP_MSGS, JSON.stringify(initMsg));
        } else {
          const char = charList.find(c => c.id === charId) || charList[0];
          const initMsg: Message[] = [{
            id: '1',
            sender: 'ai',
            text: char.greeting,
            swipes: [char.greeting],
            swipeIndex: 0,
            charId: char.id,
            charName: char.name,
            avatar: char.avatar,
          }];
          setMessages(initMsg);
          await AsyncStorage.setItem(STORAGE_KEYS.MSG_PREFIX + charId, JSON.stringify(initMsg));
        }
      }
      isAtBottomRef.current = true;
      scrollToBottom(false);
    } catch (e) {
      console.error('加载消息异常', e);
    }
  };

  const updateAndSaveMessages = async (newMsgs: Message[]) => {
    setMessages(newMsgs);
    try {
      const storageKey = isGroupMode ? STORAGE_KEYS.GROUP_MSGS : (STORAGE_KEYS.MSG_PREFIX + activeCharId);
      await AsyncStorage.setItem(storageKey, JSON.stringify(newMsgs));
    } catch (e) {}
  };

  const toggleGroupMode = async (groupState: boolean) => {
    stopAudio();
    setIsGroupMode(groupState);
    await loadCharMessages(activeCharId, characters, groupState);
  };

  const toggleGroupMember = async (charId: string) => {
    let updated: string[] = [];
    if (groupCharIds.includes(charId)) {
      if (groupCharIds.length <= 1) {
        Alert.alert('提示', '群聊至少需要留一名角色！');
        return;
      }
      updated = groupCharIds.filter(id => id !== charId);
    } else {
      updated = [...groupCharIds, charId];
    }
    setGroupCharIds(updated);
    await AsyncStorage.setItem(STORAGE_KEYS.GROUP_CHAR_IDS, JSON.stringify(updated));
  };

  const updateAndSaveLore = async (newList: LoreEntry[]) => {
    setLoreEntries(newList);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.LOREBOOK, JSON.stringify(newList));
    } catch (e) {}
  };

  const switchSwipe = async (msgId: string, newIndex: number) => {
    if (loading) return;
    stopAudio();
    const updated = messages.map(m => {
      if (m.id === msgId && m.swipes && m.swipes[newIndex] !== undefined) {
        return {
          ...m,
          swipeIndex: newIndex,
          text: m.swipes[newIndex]
        };
      }
      return m;
    });
    await updateAndSaveMessages(updated);
  };

  const switchCharacter = async (charId: string) => {
    stopAudio();
    setActiveCharId(charId);
    await AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_CHAR_ID, charId);
    await loadCharMessages(charId, characters, false);
    setIsGroupMode(false);
    setIsCharModalOpen(false);
  };

  const deleteCharacter = (charId: string) => {
    if (characters.length <= 1) {
      Alert.alert('提示', '至少需要保留一个角色！');
      return;
    }

    const targetChar = characters.find(c => c.id === charId);

    Alert.alert(
      '确认删除',
      `确定要删除角色 [${targetChar?.name || '未知'}] 及其聊天记录和专属世界书设定吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            stopAudio();

            const updatedChars = characters.filter(c => c.id !== charId);
            setCharacters(updatedChars);
            await AsyncStorage.setItem(STORAGE_KEYS.CHARACTERS, JSON.stringify(updatedChars));

            const updatedLore = loreEntries.filter(l => l.charId !== charId);
            await updateAndSaveLore(updatedLore);

            await AsyncStorage.removeItem(STORAGE_KEYS.MSG_PREFIX + charId);

            const updatedGroupIds = groupCharIds.filter(id => id !== charId);
            setGroupCharIds(updatedGroupIds);
            await AsyncStorage.setItem(STORAGE_KEYS.GROUP_CHAR_IDS, JSON.stringify(updatedGroupIds));

            if (activeCharId === charId) {
              const nextActiveId = updatedChars[0].id;
              setActiveCharId(nextActiveId);
              await AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_CHAR_ID, nextActiveId);
              await loadCharMessages(nextActiveId, updatedChars, false);
            }

            Alert.alert('已删除', `角色 [${targetChar?.name}] 已成功删除！`);
          }
        }
      ]
    );
  };

  const openEditLore = (entry?: LoreEntry) => {
    if (entry) {
      setEditingLore(entry);
      setLoreTargetCharId(entry.charId || 'global');
      setLoreKeysInput(entry.keys);
      setLoreContentInput(entry.content);
    } else {
      setEditingLore(null);
      setLoreTargetCharId(loreFilterCharId === 'global' || loreFilterCharId === 'all' ? 'global' : activeCharId);
      setLoreKeysInput('');
      setLoreContentInput('');
    }
    setIsEditLoreOpen(true);
  };

  const saveLoreEntry = async () => {
    if (!loreKeysInput.trim() || !loreContentInput.trim()) {
      Alert.alert('提示', '请填写关键词和设定内容！');
      return;
    }

    let newList: LoreEntry[] = [];
    if (editingLore) {
      newList = loreEntries.map(item => item.id === editingLore.id ? {
        ...item,
        charId: loreTargetCharId,
        keys: loreKeysInput.trim(),
        content: loreContentInput.trim(),
      } : item);
    } else {
      const newEntry: LoreEntry = {
        id: `lore_${Date.now()}`,
        charId: loreTargetCharId,
        keys: loreKeysInput.trim(),
        content: loreContentInput.trim(),
        enabled: true,
      };
      newList = [...loreEntries, newEntry];
    }

    await updateAndSaveLore(newList);
    setIsEditLoreOpen(false);
  };

  const toggleLoreEntry = async (id: string) => {
    const newList = loreEntries.map(item => item.id === id ? { ...item, enabled: !item.enabled } : item);
    await updateAndSaveLore(newList);
  };

  const deleteLoreEntry = async (id: string) => {
    const newList = loreEntries.filter(item => item.id !== id);
    await updateAndSaveLore(newList);
  };

  const getTriggeredLore = (historyMsgs: Message[]): string[] => {
    const textToScan = historyMsgs.slice(-4).map(m => m.text).join(' ').toLowerCase();
    const triggered: string[] = [];

    loreEntries.forEach(entry => {
      if (!entry.enabled || !entry.keys.trim()) return;

      if (!isGroupMode && entry.charId && entry.charId !== 'global' && entry.charId !== activeCharId) {
        return;
      }

      const keys = entry.keys.split(/[,，]/).map(k => k.trim().toLowerCase()).filter(Boolean);
      if (keys.some(key => textToScan.includes(key))) {
        triggered.push(entry.content);
      }
    });

    return triggered;
  };

  const exportCharacterCard = async (char: Character) => {
    try {
      const docDir = (FileSystem as any).documentDirectory ?? '';
      const fileUri = `${docDir}${char.name}_角色卡.json`;
      
      const charLore = loreEntries.filter(l => l.charId === char.id);

      const exportData = {
        name: char.name,
        description: char.prompt,
        first_mes: char.greeting,
        avatar: char.avatar,
        pitch: char.pitch,
        rate: char.rate,
        autoSpeak: char.autoSpeak,
        character_book: {
          entries: charLore.map(l => ({
            keys: l.keys.split(/[,，]/).map(k => k.trim()),
            content: l.content,
            enabled: l.enabled
          }))
        },
        creator: 'TavernApp Mobile',
      };

      await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(exportData, null, 2));

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri);
      } else {
        Alert.alert('提示', `已成功生成导出文件：\n${fileUri}`);
      }
    } catch (e: any) {
      Alert.alert('导出失败', e.message);
    }
  };

  const importCharacterFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) return;

      const file = res.assets[0];

      if (file.size && file.size > 5 * 1024 * 1024) {
        Alert.alert('文件体积过大', '该角色卡文件体积超过 5MB，直接读取容易引发手机内存溢出崩溃。\n\n建议对图片压缩或粘贴 JSON 文本导入！');
        return;
      }

      const fileNameLower = (file.name || '').toLowerCase();
      const isPng = fileNameLower.endsWith('.png') || file.mimeType?.includes('image');

      if (isPng) {
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
        const decodedText = decodeBase64Utf8(base64);
        const parsed = extractCharAndLoreFromText(decodedText, file.uri);

        if (parsed) {
          await addNewCharacterAndSwitch(parsed.character, parsed.loreEntries, parsed.hasCustomAvatar);
        } else {
          setNewCharAvatar(file.uri);
          setIsCharModalOpen(false);
          setIsCreateCharOpen(true);
          Alert.alert('提示', '此 PNG 图片未包含嵌入的角色数据，已自动设置为新建角色的头像！');
        }
      } else {
        const jsonContent = await FileSystem.readAsStringAsync(file.uri);
        const parsed = extractCharAndLoreFromText(jsonContent);

        if (parsed) {
          await addNewCharacterAndSwitch(parsed.character, parsed.loreEntries, parsed.hasCustomAvatar);
        } else {
          Alert.alert('解析失败', '无法从该文件中识别出有效的 JSON 角色卡格式！');
        }
      }
    } catch (e: any) {
      Alert.alert('导入失败', e.message);
    }
  };

  const importCharacterFromText = async () => {
    if (!pasteJsonText.trim()) return;
    const parsed = extractCharAndLoreFromText(pasteJsonText);
    if (parsed) {
      setIsPasteJsonOpen(false);
      setPasteJsonText('');
      await addNewCharacterAndSwitch(parsed.character, parsed.loreEntries, parsed.hasCustomAvatar);
    } else {
      Alert.alert('解析失败', '请检查粘贴的文本是否为有效的 JSON 角色卡格式！');
    }
  };

  const addNewCharacterAndSwitch = async (newChar: Character, newLore: LoreEntry[] = [], hasCustomAvatar: boolean = false) => {
    const updatedChars = [...characters, newChar];
    setCharacters(updatedChars);
    await AsyncStorage.setItem(STORAGE_KEYS.CHARACTERS, JSON.stringify(updatedChars));

    if (newLore.length > 0) {
      const mergedLore = [...loreEntries, ...newLore];
      setLoreEntries(mergedLore);
      await AsyncStorage.setItem(STORAGE_KEYS.LOREBOOK, JSON.stringify(mergedLore));
    }

    setIsCharModalOpen(false);
    await switchCharacter(newChar.id);

    let msgStr = `已成功导入角色：[${newChar.name}]！`;
    if (newLore.length > 0) {
      msgStr += `\n已同步解析并绑定了 ${newLore.length} 条世界书设定！`;
    }

    if (!hasCustomAvatar) {
      Alert.alert(
        '导入成功',
        `${msgStr}\n\n该 JSON 角色卡未内置图片数据。是否现在从相册为 [${newChar.name}] 选择一张头像？`,
        [
          { text: '稍后再说', style: 'cancel' },
          {
            text: '选择头像',
            onPress: () => {
              pickLocalImage(async (uri) => {
                const charList = await AsyncStorage.getItem(STORAGE_KEYS.CHARACTERS);
                if (charList) {
                  const list: Character[] = JSON.parse(charList);
                  const updated = list.map(c => c.id === newChar.id ? { ...c, avatar: uri } : c);
                  setCharacters(updated);
                  await AsyncStorage.setItem(STORAGE_KEYS.CHARACTERS, JSON.stringify(updated));
                }
              });
            }
          }
        ]
      );
    } else {
      Alert.alert('导入成功', msgStr);
    }
  };

  const openEditCharacter = (char: Character) => {
    setEditingChar(char);
    setEditCharName(char.name);
    setEditCharPrompt(char.prompt);
    setEditCharAvatar(char.avatar);
    setEditCharGreeting(char.greeting);
    setEditCharPitch((char.pitch ?? 1.0).toString());
    setEditCharRate((char.rate ?? 1.0).toString());
    setEditCharAutoSpeak(char.autoSpeak || false);
    setIsCharModalOpen(false);
    setIsEditCharOpen(true);
  };

  const saveEditedCharacter = async () => {
    if (!editingChar) return;
    if (!editCharName.trim() || !editCharPrompt.trim()) {
      Alert.alert('提示', '角色名称和设定不能为空！');
      return;
    }

    const updatedChars = characters.map(c => {
      if (c.id === editingChar.id) {
        return {
          ...c,
          name: editCharName.trim(),
          prompt: editCharPrompt.trim(),
          avatar: editCharAvatar.trim() || DEFAULT_USER_AVATAR,
          greeting: editCharGreeting.trim() || `你好！我是${editCharName.trim()}。`,
          pitch: parseFloat(editCharPitch) || 1.0,
          rate: parseFloat(editCharRate) || 1.0,
          autoSpeak: editCharAutoSpeak,
        };
      }
      return c;
    });

    setCharacters(updatedChars);

    try {
      await AsyncStorage.setItem(STORAGE_KEYS.CHARACTERS, JSON.stringify(updatedChars));
      setIsEditCharOpen(false);
      setEditingChar(null);
      Alert.alert('成功', '角色卡修改已保存！');
    } catch (e) {
      Alert.alert('错误', '保存失败');
    }
  };

  const createNewCharacter = async () => {
    if (!newCharName.trim() || !newCharPrompt.trim()) {
      Alert.alert('提示', '请填写角色名称和角色设定！');
      return;
    }

    const newChar: Character = {
      id: Date.now().toString(),
      name: newCharName.trim(),
      prompt: newCharPrompt.trim() + ' 格式规范：请把动作和心理描写放在 *号 之间。',
      avatar: newCharAvatar.trim() || DEFAULT_USER_AVATAR,
      greeting: newCharGreeting.trim() || `你好！我是${newCharName.trim()}。`,
      pitch: parseFloat(newCharPitch) || 1.0,
      rate: parseFloat(newCharRate) || 1.0,
      autoSpeak: newCharAutoSpeak,
    };

    const updatedChars = [...characters, newChar];
    setCharacters(updatedChars);

    try {
      await AsyncStorage.setItem(STORAGE_KEYS.CHARACTERS, JSON.stringify(updatedChars));
      setNewCharName('');
      setNewCharPrompt('');
      setNewCharAvatar('');
      setNewCharGreeting('');
      setNewCharPitch('1.0');
      setNewCharRate('1.0');
      setNewCharAutoSpeak(false);
      setIsCreateCharOpen(false);

      await switchCharacter(newChar.id);
      Alert.alert('成功', `角色 [${newChar.name}] 创建成功！`);
    } catch (e) {
      Alert.alert('错误', '创建角色失败');
    }
  };

  const openSettings = () => {
    setTempApiKey(apiKey);
    setTempBaseUrl(baseUrl);
    setTempModelName(modelName);
    setTempUserAvatar(userAvatar);
    setTempBgImage(bgImage);
    setTempMaxContext(maxContext);
    setTempUserPersona(userPersona);
    setTempTemperature(temperature);
    setTempTopP(topP);
    setTempPresencePenalty(presencePenalty);
    setIsSettingsOpen(true);
  };

  const saveSettings = async () => {
    const trimmedKey = tempApiKey.trim();
    const trimmedUrl = tempBaseUrl.trim() || DEFAULT_BASE_URL;
    const trimmedModel = tempModelName.trim() || DEFAULT_MODEL_NAME;
    const trimmedUserAvatar = tempUserAvatar.trim() || DEFAULT_USER_AVATAR;
    const trimmedBgImage = tempBgImage.trim() || DEFAULT_BG_IMAGE;
    const trimmedMaxContext = tempMaxContext.trim() || '10';
    const trimmedUserPersona = tempUserPersona.trim() || DEFAULT_USER_PERSONA;
    const trimmedTemp = tempTemperature.trim() || '0.7';
    const trimmedTopP = tempTopP.trim() || '1.0';
    const trimmedPresence = tempPresencePenalty.trim() || '0.0';

    setApiKey(trimmedKey);
    setBaseUrl(trimmedUrl);
    setModelName(trimmedModel);
    setUserAvatar(trimmedUserAvatar);
    setBgImage(trimmedBgImage);
    setMaxContext(trimmedMaxContext);
    setUserPersona(trimmedUserPersona);
    setTemperature(trimmedTemp);
    setTopP(trimmedTopP);
    setPresencePenalty(trimmedPresence);

    try {
      await AsyncStorage.setItem(STORAGE_KEYS.API_KEY, trimmedKey);
      await AsyncStorage.setItem(STORAGE_KEYS.BASE_URL, trimmedUrl);
      await AsyncStorage.setItem(STORAGE_KEYS.MODEL_NAME, trimmedModel);
      await AsyncStorage.setItem(STORAGE_KEYS.USER_AVATAR, trimmedUserAvatar);
      await AsyncStorage.setItem(STORAGE_KEYS.BG_IMAGE, trimmedBgImage);
      await AsyncStorage.setItem(STORAGE_KEYS.MAX_CONTEXT, trimmedMaxContext);
      await AsyncStorage.setItem(STORAGE_KEYS.USER_PERSONA, trimmedUserPersona);
      await AsyncStorage.setItem(STORAGE_KEYS.TEMPERATURE, trimmedTemp);
      await AsyncStorage.setItem(STORAGE_KEYS.TOP_P, trimmedTopP);
      await AsyncStorage.setItem(STORAGE_KEYS.PRESENCE_PENALTY, trimmedPresence);

      setIsSettingsOpen(false);
      Alert.alert('提示', '配置参数已成功保存！');
    } catch (e) {
      Alert.alert('错误', '保存配置失败');
    }
  };

  const clearChatHistory = async () => {
    stopAudio();
    const resetMessages: Message[] = isGroupMode ? [{
      id: '1',
      sender: 'ai',
      text: '*重置聊天！欢迎来到多人群聊派对！*',
      swipes: ['*重置聊天！欢迎来到多人群聊派对！*'],
      swipeIndex: 0,
      charName: '系统公告',
      avatar: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=120',
    }] : [{
      id: '1',
      sender: 'ai',
      text: activeChar.greeting,
      swipes: [activeChar.greeting],
      swipeIndex: 0,
      charId: activeChar.id,
      charName: activeChar.name,
      avatar: activeChar.avatar,
    }];

    await updateAndSaveMessages(resetMessages);
    setIsSettingsOpen(false);
    Alert.alert('提示', '已重置聊天历史！');
  };

  const renderFormattedText = (text: string, isUser: boolean) => {
    const parts = text.split(/(\*[^*]+\*)/g);
    return (
      <Text style={isUser ? styles.userText : styles.aiText}>
        {parts.map((part, index) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return <Text key={index} style={styles.actionText}>{part}</Text>;
          }
          return part;
        })}
      </Text>
    );
  };

  const fetchStreamResponse = (
    historyMsgs: Message[], 
    targetAiMsgId: string, 
    targetSwipeIndex: number, 
    baseList: Message[],
    speakerChar: Character
  ) => {
    setLoading(true);
    setMessages(baseList);
    if (isAtBottomRef.current) {
      scrollToBottom();
    }

    const limit = parseInt(maxContext, 10) || 10;
    const slicedHistory = historyMsgs.slice(-limit);

    const triggeredLore = getTriggeredLore(historyMsgs);
    let loreText = '';
    if (triggeredLore.length > 0) {
      loreText = `\n\n【补充背景世界书资料】:\n` + triggeredLore.join('\n\n');
    }

    let combinedSystemPrompt = '';

    if (isGroupMode) {
      const membersPrompt = groupMembers.map((m, idx) => `${idx + 1}. 【${m.name}】：${m.prompt}`).join('\n');
      combinedSystemPrompt = `【多人群聊大厅指令】\n当前聊天室成员：\n${membersPrompt}\n\n你现在需要扮演【${speakerChar.name}】做出回复。\n【关于对话玩家(用户)的设定】：\n${userPersona.trim()}${loreText}\n\n【注意】：请严格保持【${speakerChar.name}】的性格，回应玩家或群聊里其他人的发言。格式规范：请把动作和心理描写放在 *号 之间。`;
    } else {
      combinedSystemPrompt = `${activeChar.prompt}${userPersona.trim() ? `\n\n【关于对话玩家(用户)的设定】：\n${userPersona.trim()}` : ''}${loreText}`;
    }

    const apiMessages = [
      { role: 'system', content: combinedSystemPrompt },
      ...slicedHistory.map(m => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: isGroupMode && m.charName ? `【${m.charName}】: ${m.text}` : m.text
      }))
    ];

    let accumulatedText = '';
    let processedLength = 0;
    let buffer = '';

    const xhr = new XMLHttpRequest();
    xhr.open('POST', baseUrl);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${apiKey}`);

    xhr.onprogress = () => {
      const responseText = xhr.responseText;
      const newChunk = responseText.substring(processedLength);
      processedLength = responseText.length;
      buffer += newChunk;

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data: ')) {
          const dataStr = trimmed.slice(6).trim();
          if (dataStr === '[DONE]') break;
          try {
            const parsed = JSON.parse(dataStr);
            const delta = parsed.choices?.[0]?.delta?.content || '';
            if (delta) {
              accumulatedText += delta;
              setMessages(prev =>
                prev.map(msg => {
                  if (msg.id === targetAiMsgId) {
                    const updatedSwipes = [...(msg.swipes || [])];
                    updatedSwipes[targetSwipeIndex] = accumulatedText;
                    return {
                      ...msg,
                      text: accumulatedText,
                      swipes: updatedSwipes,
                      swipeIndex: targetSwipeIndex
                    };
                  }
                  return msg;
                })
              );
              if (isAtBottomRef.current) {
                scrollToBottom(false);
              }
            }
          } catch (e) {}
        }
      }
    };

    xhr.onload = async () => {
      setLoading(false);
      const finalMsgText = accumulatedText || '（AI 未返回有效回复）';
      
      setMessages(prev => {
        const finalMsgs = prev.map(msg => {
          if (msg.id === targetAiMsgId) {
            const updatedSwipes = [...(msg.swipes || [])];
            updatedSwipes[targetSwipeIndex] = finalMsgText;
            return {
              ...msg,
              text: finalMsgText,
              swipes: updatedSwipes,
              swipeIndex: targetSwipeIndex
            };
          }
          return msg;
        });
        updateAndSaveMessages(finalMsgs);
        return finalMsgs;
      });

      if (isAtBottomRef.current) {
        scrollToBottom();
      }

      if (speakerChar.autoSpeak) {
        handleSpeak(targetAiMsgId, finalMsgText, speakerChar.id);
      }
    };

    xhr.onerror = () => {
      setLoading(false);
      setMessages(prev =>
        prev.map(msg => msg.id === targetAiMsgId ? { ...msg, text: '请求失败，请检查网络、Base URL 或 API Key' } : msg)
      );
    };

    xhr.send(JSON.stringify({
      model: modelName,
      messages: apiMessages,
      stream: true,
      temperature: parseFloat(temperature) || 0.7,
      top_p: parseFloat(topP) || 1.0,
      presence_penalty: parseFloat(presencePenalty) || 0.0,
    }));
  };

  const determineSpeaker = (): Character => {
    if (!isGroupMode) return activeChar;

    if (targetSpeakerId !== 'auto') {
      const selected = groupMembers.find(c => c.id === targetSpeakerId);
      if (selected) return selected;
    }

    const lastAiMsg = [...messages].reverse().find(m => m.sender === 'ai' && m.charId);
    if (lastAiMsg && groupMembers.length > 1) {
      const otherMembers = groupMembers.filter(c => c.id !== lastAiMsg.charId);
      return otherMembers[Math.floor(Math.random() * otherMembers.length)];
    }

    return groupMembers[Math.floor(Math.random() * groupMembers.length)] || activeChar;
  };

  const sendMessage = () => {
    if (!inputText.trim() || loading) return;

    if (!apiKey) {
      Alert.alert('提示', '请先点击右上角“⚙️ 设置”配置 API Key！');
      return;
    }

    isAtBottomRef.current = true;

    const speakerChar = determineSpeaker();

    const userMsg: Message = { id: Date.now().toString(), sender: 'user', text: inputText };
    const historyMsgs = [...messages, userMsg];
    setInputText('');

    const aiMsgId = (Date.now() + 1).toString();
    const initialAiMsg: Message = {
      id: aiMsgId,
      sender: 'ai',
      text: '...',
      swipes: ['...'],
      swipeIndex: 0,
      charId: speakerChar.id,
      charName: speakerChar.name,
      avatar: speakerChar.avatar,
    };

    const baseList = [...historyMsgs, initialAiMsg];
    fetchStreamResponse(historyMsgs, aiMsgId, 0, baseList, speakerChar);
  };

  const regenerateOrAddSwipe = () => {
    if (loading) return;
    if (!apiKey) {
      Alert.alert('提示', '请先配置 API Key！');
      return;
    }

    isAtBottomRef.current = true;

    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.sender !== 'ai') return;

    const speakerChar = characters.find(c => c.id === lastMsg.charId) || determineSpeaker();

    const historyMsgs = messages.slice(0, -1);
    const currentSwipes = lastMsg.swipes && lastMsg.swipes.length > 0 ? lastMsg.swipes : [lastMsg.text];
    const newSwipeIndex = currentSwipes.length;
    const newSwipes = [...currentSwipes, '...'];

    const updatedLastMsg: Message = {
      ...lastMsg,
      text: '...',
      swipes: newSwipes,
      swipeIndex: newSwipeIndex
    };

    const baseList = [...historyMsgs, updatedLastMsg];
    fetchStreamResponse(historyMsgs, lastMsg.id, newSwipeIndex, baseList, speakerChar);
  };

  const insertQuickText = (prefix: string, suffix: string = '') => {
    setInputText(prev => `${prefix}${prev}${suffix}`);
  };

  const handleLongPressMessage = (msg: Message) => {
    Alert.alert(
      '消息操作',
      '请选择要执行的操作：',
      [
        {
          text: '✏️ 编辑此消息',
          onPress: () => {
            setEditingMsg(msg);
            setEditText(msg.text);
          }
        },
        {
          text: '🗑️ 删除此消息',
          style: 'destructive',
          onPress: async () => {
            if (speakingMsgId === msg.id) stopAudio();
            const updated = messages.filter(m => m.id !== msg.id);
            await updateAndSaveMessages(updated);
          }
        },
        { text: '取消', style: 'cancel' }
      ]
    );
  };

  const saveEditedMessage = async () => {
    if (!editingMsg) return;
    const updated = messages.map(m => {
      if (m.id === editingMsg.id) {
        if (m.sender === 'ai' && m.swipes && m.swipeIndex !== undefined) {
          const newSwipes = [...m.swipes];
          newSwipes[m.swipeIndex] = editText;
          return {
            ...m,
            text: editText,
            swipes: newSwipes
          };
        }
        return { ...m, text: editText };
      }
      return m;
    });
    await updateAndSaveMessages(updated);
    setEditingMsg(null);
  };

  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
  const lastMsgIsAI = lastMsg && lastMsg.sender === 'ai';

  const filteredLoreEntries = loreEntries.filter(item => {
    if (loreFilterCharId === 'all') return true;
    if (loreFilterCharId === 'global') return !item.charId || item.charId === 'global';
    if (loreFilterCharId === 'current') return (!item.charId || item.charId === 'global' || item.charId === activeCharId);
    return item.charId === loreFilterCharId;
  });

  return (
    <SafeAreaProvider>
      <ImageBackground source={{ uri: bgImage }} style={styles.bgImage} resizeMode="cover">
        <View style={styles.overlay}>
          <SafeAreaView style={styles.container}>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              
              <View style={styles.header}>
                {isGroupMode ? (
                  <TouchableOpacity style={styles.headerTitleContainer} onPress={() => setIsGroupConfigOpen(true)}>
                    <View style={{ flexDirection: 'row', marginRight: 8 }}>
                      {groupMembers.slice(0, 3).map((m, i) => (
                        <Image key={m.id} source={{ uri: m.avatar }} style={[styles.headerAvatar, { marginLeft: i > 0 ? -12 : 0 }]} />
                      ))}
                    </View>
                    <View>
                      <Text style={styles.headerTitle}>👥 多人群聊派对 ({groupMembers.length}人)</Text>
                      <Text style={styles.headerSub}>点击管理群成员 ▾</Text>
                    </View>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.headerTitleContainer} onPress={() => setIsCharModalOpen(true)}>
                    <Image source={{ uri: activeChar.avatar }} style={styles.headerAvatar} />
                    <View>
                      <Text style={styles.headerTitle}>✨ {activeChar.name}</Text>
                      <Text style={styles.headerSub}>点击切换角色 / 模式 ▾</Text>
                    </View>
                  </TouchableOpacity>
                )}

                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TouchableOpacity style={[styles.settingsButton, { marginRight: 6 }]} onPress={() => toggleGroupMode(!isGroupMode)}>
                    <Text style={styles.settingsButtonText}>{isGroupMode ? '✨ 单聊' : '👥 群聊'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={[styles.settingsButton, { marginRight: 6 }]} onPress={() => setIsLorebookOpen(true)}>
                    <Text style={styles.settingsButtonText}>📖 世界书</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.settingsButton} onPress={openSettings}>
                    <Text style={styles.settingsButtonText}>⚙️ 设置</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <FlatList
                ref={flatListRef}
                data={messages}
                keyExtractor={(item) => item.id}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                onContentSizeChange={() => {
                  if (isAtBottomRef.current) {
                    scrollToBottom(false);
                  }
                }}
                renderItem={({ item }) => {
                  const isUser = item.sender === 'user';
                  const hasMultipleSwipes = !isUser && item.swipes && item.swipes.length > 1;
                  const currentSwipeIdx = item.swipeIndex || 0;
                  const isSpeaking = speakingMsgId === item.id;
                  const displayAvatar = isUser ? userAvatar : (item.avatar || activeChar.avatar);
                  const displayName = item.charName || activeChar.name;

                  return (
                    <View style={[styles.messageRow, isUser ? styles.userRow : styles.aiRow]}>
                      <Image source={{ uri: displayAvatar }} style={styles.avatar} />
                      <View style={{ maxWidth: '75%' }}>
                        {!isUser && isGroupMode && (
                          <Text style={styles.speakerNameTag}>{displayName}</Text>
                        )}
                        
                        <TouchableOpacity 
                          activeOpacity={0.8}
                          onLongPress={() => handleLongPressMessage(item)}
                          style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}
                        >
                          {renderFormattedText(item.text, isUser)}

                          {!isUser && (
                            <View style={styles.swipeBar}>
                              <TouchableOpacity 
                                style={styles.speechBtn} 
                                onPress={() => handleSpeak(item.id, item.text, item.charId)}
                              >
                                <Text style={styles.speechBtnText}>
                                  {isSpeaking ? '⏹️ 停止' : '🔊 朗读'}
                                </Text>
                              </TouchableOpacity>

                              {hasMultipleSwipes && (
                                <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 12 }}>
                                  <TouchableOpacity 
                                    disabled={currentSwipeIdx <= 0 || loading}
                                    onPress={() => switchSwipe(item.id, currentSwipeIdx - 1)}
                                    style={styles.swipeBtn}
                                  >
                                    <Text style={[styles.swipeBtnText, currentSwipeIdx <= 0 && styles.disabledSwipeText]}>◀</Text>
                                  </TouchableOpacity>

                                  <Text style={styles.swipeCounter}>
                                    {currentSwipeIdx + 1} / {item.swipes?.length}
                                  </Text>

                                  <TouchableOpacity 
                                    disabled={currentSwipeIdx >= (item.swipes?.length || 1) - 1 || loading}
                                    onPress={() => switchSwipe(item.id, currentSwipeIdx + 1)}
                                    style={styles.swipeBtn}
                                  >
                                    <Text style={[styles.swipeBtnText, currentSwipeIdx >= (item.swipes?.length || 1) - 1 && styles.disabledSwipeText]}>▶</Text>
                                  </TouchableOpacity>
                                </View>
                              )}
                            </View>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                }}
                contentContainerStyle={styles.messageList}
              />

              {lastMsgIsAI && !loading && (
                <View style={styles.regenContainer}>
                  <TouchableOpacity style={styles.regenButton} onPress={regenerateOrAddSwipe}>
                    <Text style={styles.regenButtonText}>
                      🔄 生成新回复变体 (Swipe {(lastMsg.swipes?.length || 1) > 1 ? `已存${lastMsg.swipes?.length}个` : ''})
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {isGroupMode && (
                <View style={styles.speakerSelectBar}>
                  <Text style={styles.speakerBarLabel}>💬 下位发言人：</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <TouchableOpacity 
                      style={[styles.speakerChip, targetSpeakerId === 'auto' && styles.activeSpeakerChip]}
                      onPress={() => setTargetSpeakerId('auto')}
                    >
                      <Text style={[styles.speakerChipText, targetSpeakerId === 'auto' && styles.activeSpeakerChipText]}>
                        🤖 自动接话
                      </Text>
                    </TouchableOpacity>

                    {groupMembers.map(m => (
                      <TouchableOpacity 
                        key={m.id}
                        style={[styles.speakerChip, targetSpeakerId === m.id && styles.activeSpeakerChip]}
                        onPress={() => setTargetSpeakerId(m.id)}
                      >
                        <Text style={[styles.speakerChipText, targetSpeakerId === m.id && styles.activeSpeakerChipText]}>
                          ✨ {m.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              <View style={styles.quickBar}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <TouchableOpacity style={styles.quickChip} onPress={() => insertQuickText('*', '*')}>
                    <Text style={styles.quickChipText}>✨ *动作描写*</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.quickChip} onPress={() => insertQuickText('*（心里想：', '）*')}>
                    <Text style={styles.quickChipText}>💭 （心理活动）</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.quickChip} onPress={() => setInputText('（继续接下来的话题...）')}>
                    <Text style={styles.quickChipText}>⏩ 快捷追问“继续”</Text>
                  </TouchableOpacity>
                </ScrollView>
              </View>

              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder={isGroupMode ? "在群聊里发言..." : `与 ${activeChar.name} 对话...`}
                  placeholderTextColor="#aaa"
                />
                <TouchableOpacity style={styles.sendButton} onPress={sendMessage} disabled={loading}>
                  <Text style={styles.sendButtonText}>{loading ? '...' : '发送'}</Text>
                </TouchableOpacity>
              </View>

              {/* 👥 群聊成员管理 Modal */}
              <Modal visible={isGroupConfigOpen} animationType="slide" transparent={true} onRequestClose={() => setIsGroupConfigOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>👥 群聊成员管理</Text>
                    <Text style={{ color: '#aaa', fontSize: 12, marginBottom: 12, textAlign: 'center' }}>
                      勾选加入群聊的角色，至少选择一人
                    </Text>

                    <ScrollView style={{ maxHeight: 320 }}>
                      {characters.map(item => {
                        const isSelected = groupCharIds.includes(item.id);
                        return (
                          <TouchableOpacity 
                            key={item.id} 
                            style={[styles.charCard, isSelected && styles.activeCharCard]}
                            onPress={() => toggleGroupMember(item.id)}
                          >
                            <Image source={{ uri: item.avatar }} style={styles.charCardAvatar} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.charCardName}>{item.name}</Text>
                              <Text style={styles.charCardGreeting} numberOfLines={1}>{item.greeting}</Text>
                            </View>
                            <Switch 
                              value={isSelected} 
                              onValueChange={() => toggleGroupMember(item.id)}
                              thumbColor={isSelected ? '#6c5ce7' : '#aaa'}
                            />
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>

                    <TouchableOpacity style={[styles.modalButton, styles.saveButton, { marginTop: 16 }]} onPress={() => setIsGroupConfigOpen(false)}>
                      <Text style={styles.buttonText}>进入群聊</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </Modal>

              {/* 📖 设定集 Modal */}
              <Modal visible={isLorebookOpen} animationType="slide" transparent={true} onRequestClose={() => setIsLorebookOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>📖 设定集 / 世界书 (Lorebook)</Text>
                    
                    <View style={{ marginBottom: 10 }}>
                      <Text style={{ color: '#aaa', fontSize: 12, marginBottom: 6 }}>筛选设定类别：</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <TouchableOpacity 
                          style={[styles.speakerChip, loreFilterCharId === 'current' && styles.activeSpeakerChip]}
                          onPress={() => setLoreFilterCharId('current')}
                        >
                          <Text style={[styles.speakerChipText, loreFilterCharId === 'current' && styles.activeSpeakerChipText]}>
                            ✨ 当前角色关联 ({activeChar.name})
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity 
                          style={[styles.speakerChip, loreFilterCharId === 'global' && styles.activeSpeakerChip]}
                          onPress={() => setLoreFilterCharId('global')}
                        >
                          <Text style={[styles.speakerChipText, loreFilterCharId === 'global' && styles.activeSpeakerChipText]}>
                            🌐 仅看全局通用设定
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity 
                          style={[styles.speakerChip, loreFilterCharId === 'all' && styles.activeSpeakerChip]}
                          onPress={() => setLoreFilterCharId('all')}
                        >
                          <Text style={[styles.speakerChipText, loreFilterCharId === 'all' && styles.activeSpeakerChipText]}>
                            📚 查看所有设定
                          </Text>
                        </TouchableOpacity>
                      </ScrollView>
                    </View>

                    <ScrollView style={{ maxHeight: 300 }}>
                      {filteredLoreEntries.map(item => {
                        const ownerChar = characters.find(c => c.id === item.charId);
                        const ownerName = item.charId === 'global' || !item.charId ? '🌐 全局' : `👤 ${ownerChar?.name || '未知角色'}`;

                        return (
                          <View key={item.id} style={styles.loreCard}>
                            <View style={{ flex: 1, marginRight: 8 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                <Text style={styles.loreCardKeys}>🔑 {item.keys}</Text>
                                <Text style={styles.loreOwnerTag}>{ownerName}</Text>
                              </View>
                              <Text style={styles.loreCardContent} numberOfLines={2}>{item.content}</Text>
                            </View>

                            <Switch 
                              value={item.enabled} 
                              onValueChange={() => toggleLoreEntry(item.id)}
                              thumbColor={item.enabled ? '#6c5ce7' : '#aaa'}
                            />

                            <TouchableOpacity style={styles.editCharBtn} onPress={() => openEditLore(item)}>
                              <Text style={styles.editCharBtnText}>✏️</Text>
                            </TouchableOpacity>

                            <TouchableOpacity style={[styles.editCharBtn, { backgroundColor: '#e74c3c' }]} onPress={() => deleteLoreEntry(item.id)}>
                              <Text style={styles.editCharBtnText}>🗑️</Text>
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                      {filteredLoreEntries.length === 0 && (
                        <Text style={{ color: '#666', textAlign: 'center', marginVertical: 20 }}>暂无该分类下的背景设定</Text>
                      )}
                    </ScrollView>

                    <TouchableOpacity style={styles.createCharBtn} onPress={() => openEditLore()}>
                      <Text style={styles.createCharBtnText}>➕ 新增背景设定条目</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={[styles.modalButton, styles.cancelButton, { marginTop: 12 }]} onPress={() => setIsLorebookOpen(false)}>
                      <Text style={styles.buttonText}>关闭</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </Modal>

              {/* 📖 编辑世界书条目 Modal */}
              <Modal visible={isEditLoreOpen} animationType="fade" transparent={true} onRequestClose={() => setIsEditLoreOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>{editingLore ? '✏️ 编辑背景设定条目' : '✨ 新增背景设定条目'}</Text>

                    <ScrollView>
                      <Text style={styles.label}>归属分类 / 角色：</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                        <TouchableOpacity 
                          style={[styles.speakerChip, loreTargetCharId === 'global' && styles.activeSpeakerChip]}
                          onPress={() => setLoreTargetCharId('global')}
                        >
                          <Text style={[styles.speakerChipText, loreTargetCharId === 'global' && styles.activeSpeakerChipText]}>
                            🌐 全局通用 (所有角色共享)
                          </Text>
                        </TouchableOpacity>

                        {characters.map(c => (
                          <TouchableOpacity 
                            key={c.id}
                            style={[styles.speakerChip, loreTargetCharId === c.id && styles.activeSpeakerChip]}
                            onPress={() => setLoreTargetCharId(c.id)}
                          >
                            <Text style={[styles.speakerChipText, loreTargetCharId === c.id && styles.activeSpeakerChipText]}>
                              👤 仅专属：{c.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>

                      <Text style={styles.label}>触发关键词 (用逗号隔开)：</Text>
                      <TextInput style={styles.modalInput} value={loreKeysInput} onChangeText={setLoreKeysInput} placeholder="例如: 魔法学院, 浮空岛" placeholderTextColor="#666" />

                      <Text style={styles.label}>背景资料设定内容：</Text>
                      <TextInput style={[styles.modalInput, styles.multilineInput, { height: 120 }]} value={loreContentInput} onChangeText={setLoreContentInput} placeholder="描述背景设定..." placeholderTextColor="#666" multiline={true} />
                    </ScrollView>

                    <View style={styles.modalButtonGroup}>
                      <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsEditLoreOpen(false)}>
                        <Text style={styles.buttonText}>取消</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={saveLoreEntry}>
                        <Text style={styles.buttonText}>保存</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </Modal>

              {/* 🎭 角色选择弹窗 Modal */}
              <Modal visible={isCharModalOpen} animationType="slide" transparent={true} onRequestClose={() => setIsCharModalOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>🎭 选择 / 导入 / 导出角色</Text>
                    
                    <ScrollView style={{ maxHeight: 300 }}>
                      {characters.map(item => (
                        <View key={item.id} style={[styles.charCard, item.id === activeCharId && !isGroupMode && styles.activeCharCard]}>
                          <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }} onPress={() => switchCharacter(item.id)}>
                            <Image source={{ uri: item.avatar }} style={styles.charCardAvatar} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.charCardName}>{item.name}</Text>
                              <Text style={styles.charCardGreeting} numberOfLines={1}>{item.greeting}</Text>
                            </View>
                          </TouchableOpacity>

                          <TouchableOpacity style={styles.editCharBtn} onPress={() => openEditCharacter(item)}>
                            <Text style={styles.editCharBtnText}>✏️ 编辑</Text>
                          </TouchableOpacity>

                          <TouchableOpacity style={[styles.editCharBtn, { backgroundColor: '#4b6584' }]} onPress={() => exportCharacterCard(item)}>
                            <Text style={styles.editCharBtnText}>📤 导出</Text>
                          </TouchableOpacity>

                          <TouchableOpacity style={[styles.editCharBtn, { backgroundColor: '#e74c3c' }]} onPress={() => deleteCharacter(item.id)}>
                            <Text style={styles.editCharBtnText}>🗑️ 删除</Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                    </ScrollView>

                    <View style={{ marginTop: 10 }}>
                      <TouchableOpacity style={styles.importBtn} onPress={importCharacterFile}>
                        <Text style={styles.importBtnText}>📁 从手机文件导入 (.json / .png 角色卡)</Text>
                      </TouchableOpacity>

                      <TouchableOpacity style={styles.importBtn} onPress={() => { setIsCharModalOpen(false); setIsPasteJsonOpen(true); }}>
                        <Text style={styles.importBtnText}>📋 粘贴 JSON 文本导入</Text>
                      </TouchableOpacity>

                      <TouchableOpacity style={styles.createCharBtn} onPress={() => { setIsCharModalOpen(false); setIsCreateCharOpen(true); }}>
                        <Text style={styles.createCharBtnText}>➕ 手动新建专属角色</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity style={[styles.modalButton, styles.cancelButton, { marginTop: 12 }]} onPress={() => setIsCharModalOpen(false)}>
                      <Text style={styles.buttonText}>关闭</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </Modal>

              {/* 📋 粘贴 JSON Modal */}
              <Modal visible={isPasteJsonOpen} animationType="fade" transparent={true} onRequestClose={() => setIsPasteJsonOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>📋 粘贴 JSON 导入角色</Text>
                    <Text style={styles.label}>请在下方粘贴角色的 JSON 结构文本：</Text>
                    <TextInput 
                      style={[styles.modalInput, styles.multilineInput, { height: 200 }]} 
                      value={pasteJsonText} 
                      onChangeText={setPasteJsonText} 
                      placeholder='例如: {"name": "角色名", "description": "人设..."}' 
                      placeholderTextColor="#666" 
                      multiline={true}
                      autoCapitalize="none"
                      autoCorrect={false}
                      spellCheck={false}
                      maxLength={1000000}
                    />
                    <View style={styles.modalButtonGroup}>
                      <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsPasteJsonOpen(false)}>
                        <Text style={styles.buttonText}>取消</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={importCharacterFromText}>
                        <Text style={styles.buttonText}>解析并导入</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </Modal>

              {/* ✏️ 编辑角色卡 Modal */}
              <Modal visible={isEditCharOpen} animationType="fade" transparent={true} onRequestClose={() => setIsEditCharOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>✏️ 编辑角色卡：{editingChar?.name}</Text>
                    
                    <ScrollView>
                      <Text style={styles.label}>角色名字：</Text>
                      <TextInput style={styles.modalInput} value={editCharName} onChangeText={setEditCharName} />

                      <Text style={styles.label}>角色头像：</Text>
                      <View style={styles.inputWithBtnRow}>
                        <TextInput style={[styles.modalInput, { flex: 1 }]} value={editCharAvatar} onChangeText={setEditCharAvatar} placeholder="图片链接/Base64或相册选择" placeholderTextColor="#666" />
                        <TouchableOpacity style={styles.pickImgBtn} onPress={() => pickLocalImage(setEditCharAvatar)}>
                          <Text style={styles.pickImgBtnText}>📷 相册</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                        <View style={{ flex: 0.48 }}>
                          <Text style={styles.label}>音调 Pitch (0.5~2.0)：</Text>
                          <TextInput style={styles.modalInput} value={editCharPitch} onChangeText={setEditCharPitch} keyboardType="numeric" />
                        </View>
                        <View style={{ flex: 0.48 }}>
                          <Text style={styles.label}>语速 Rate (0.5~2.0)：</Text>
                          <TextInput style={styles.modalInput} value={editCharRate} onChangeText={setEditCharRate} keyboardType="numeric" />
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                        <Text style={styles.label}>🤖 生成回复后自动朗读：</Text>
                        <Switch 
                          value={editCharAutoSpeak} 
                          onValueChange={setEditCharAutoSpeak}
                          thumbColor={editCharAutoSpeak ? '#6c5ce7' : '#aaa'}
                        />
                      </View>

                      <Text style={styles.label}>角色人设 (System Prompt)：</Text>
                      <TextInput style={[styles.modalInput, styles.multilineInput]} value={editCharPrompt} onChangeText={setEditCharPrompt} multiline={true} />

                      <Text style={styles.label}>专属开场白：</Text>
                      <TextInput style={styles.modalInput} value={editCharGreeting} onChangeText={setEditCharGreeting} />
                    </ScrollView>

                    <View style={styles.modalButtonGroup}>
                      <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsEditCharOpen(false)}>
                        <Text style={styles.buttonText}>取消</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={saveEditedCharacter}>
                        <Text style={styles.buttonText}>保存</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </Modal>

              {/* ✨ 创建新角色 Modal */}
              <Modal visible={isCreateCharOpen} animationType="fade" transparent={true} onRequestClose={() => setIsCreateCharOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>✨ 新建专属角色</Text>
                    
                    <ScrollView>
                      <Text style={styles.label}>角色名字：</Text>
                      <TextInput style={styles.modalInput} value={newCharName} onChangeText={setNewCharName} placeholder="如：赛博朋克黑客 零" placeholderTextColor="#666" />

                      <Text style={styles.label}>角色头像：</Text>
                      <View style={styles.inputWithBtnRow}>
                        <TextInput style={[styles.modalInput, { flex: 1 }]} value={newCharAvatar} onChangeText={setNewCharAvatar} placeholder="图片链接或相册选择" placeholderTextColor="#666" />
                        <TouchableOpacity style={styles.pickImgBtn} onPress={() => pickLocalImage(setNewCharAvatar)}>
                          <Text style={styles.pickImgBtnText}>📷 相册</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                        <View style={{ flex: 0.48 }}>
                          <Text style={styles.label}>音调 Pitch (0.5~2.0)：</Text>
                          <TextInput style={styles.modalInput} value={newCharPitch} onChangeText={setNewCharPitch} keyboardType="numeric" />
                        </View>
                        <View style={{ flex: 0.48 }}>
                          <Text style={styles.label}>语速 Rate (0.5~2.0)：</Text>
                          <TextInput style={styles.modalInput} value={newCharRate} onChangeText={setNewCharRate} keyboardType="numeric" />
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                        <Text style={styles.label}>🤖 生成回复后自动朗读：</Text>
                        <Switch 
                          value={newCharAutoSpeak} 
                          onValueChange={setNewCharAutoSpeak}
                          thumbColor={newCharAutoSpeak ? '#6c5ce7' : '#aaa'}
                        />
                      </View>

                      <Text style={styles.label}>角色人设 (System Prompt)：</Text>
                      <TextInput style={[styles.modalInput, styles.multilineInput]} value={newCharPrompt} onChangeText={setNewCharPrompt} placeholder="描述角色的性格、语气..." placeholderTextColor="#666" multiline={true} />

                      <Text style={styles.label}>开场白 (第一句话)：</Text>
                      <TextInput style={styles.modalInput} value={newCharGreeting} onChangeText={setNewCharGreeting} placeholder="*推开门* 哟，你来了。" placeholderTextColor="#666" />
                    </ScrollView>

                    <View style={styles.modalButtonGroup}>
                      <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsCreateCharOpen(false)}>
                        <Text style={styles.buttonText}>取消</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={createNewCharacter}>
                        <Text style={styles.buttonText}>创建</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </Modal>

              {/* ⚙️ 全局设置 Modal */}
              <Modal visible={isSettingsOpen} animationType="fade" transparent={true} onRequestClose={() => setIsSettingsOpen(false)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>⚙️ 酒馆参数配置</Text>
                    
                    <ScrollView>
                      <Text style={styles.label}>AI API Key：</Text>
                      <TextInput style={styles.modalInput} value={tempApiKey} onChangeText={setTempApiKey} placeholder="填写你的 API Key / 密钥" placeholderTextColor="#666" secureTextEntry={true} />

                      <Text style={styles.label}>🌐 API 接口地址 (Base URL)：</Text>
                      <TextInput style={styles.modalInput} value={tempBaseUrl} onChangeText={setTempBaseUrl} placeholder="默认 DeepSeek，Gemini 填: https://generativelanguage.googleapis.com/v1beta/openai/chat/completions" placeholderTextColor="#666" />

                      <Text style={styles.label}>🤖 AI 模型名称 (Model Name)：</Text>
                      <TextInput style={styles.modalInput} value={tempModelName} onChangeText={setTempModelName} placeholder="如: deepseek-chat 或 gemini-1.5-flash 或 gpt-4o-mini" placeholderTextColor="#666" />

                      <Text style={styles.label}>🪪 玩家个人人设 / 我的设定 (User Persona)：</Text>
                      <TextInput style={[styles.modalInput, styles.multilineInput]} value={tempUserPersona} onChangeText={setTempUserPersona} placeholder="如：我叫雷恩..." placeholderTextColor="#666" multiline={true} />

                      <Text style={styles.label}>最大上下文记忆条数 (默认 10)：</Text>
                      <TextInput style={styles.modalInput} value={tempMaxContext} onChangeText={setTempMaxContext} placeholder="例如 10" placeholderTextColor="#666" keyboardType="number-pad" />

                      <Text style={styles.label}>🎛️ AI 发散破局度 Temperature (0.1~1.5)：</Text>
                      <TextInput style={styles.modalInput} value={tempTemperature} onChangeText={setTempTemperature} placeholder="默认 0.7" placeholderTextColor="#666" keyboardType="numeric" />

                      <Text style={styles.label}>🎯 核采样 Top_P (0.1~1.0)：</Text>
                      <TextInput style={styles.modalInput} value={tempTopP} onChangeText={setTempTopP} placeholder="默认 1.0" placeholderTextColor="#666" keyboardType="numeric" />

                      <Text style={styles.label}>🚫 重复词抑制 Presence Penalty (0.0~2.0)：</Text>
                      <TextInput style={styles.modalInput} value={tempPresencePenalty} onChangeText={setTempPresencePenalty} placeholder="默认 0.0" placeholderTextColor="#666" keyboardType="numeric" />

                      <Text style={styles.label}>全局背景大图：</Text>
                      <View style={styles.inputWithBtnRow}>
                        <TextInput style={[styles.modalInput, { flex: 1 }]} value={tempBgImage} onChangeText={setTempBgImage} placeholder="背景图 URL 或从相册选择" placeholderTextColor="#666" />
                        <TouchableOpacity style={styles.pickImgBtn} onPress={() => pickLocalImage(setTempBgImage)}>
                          <Text style={styles.pickImgBtnText}>📷 相册</Text>
                        </TouchableOpacity>
                      </View>

                      <Text style={styles.label}>玩家自己的头像：</Text>
                      <View style={styles.inputWithBtnRow}>
                        <TextInput style={[styles.modalInput, { flex: 1 }]} value={tempUserAvatar} onChangeText={setTempUserAvatar} placeholder="玩家头像 URL 或从相册选择" placeholderTextColor="#666" />
                        <TouchableOpacity style={styles.pickImgBtn} onPress={() => pickLocalImage(setTempUserAvatar)}>
                          <Text style={styles.pickImgBtnText}>📷 相册</Text>
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity style={styles.clearButton} onPress={clearChatHistory}>
                        <Text style={styles.clearButtonText}>🗑️ 清空当前聊天历史</Text>
                      </TouchableOpacity>
                    </ScrollView>

                    <View style={styles.modalButtonGroup}>
                      <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsSettingsOpen(false)}>
                        <Text style={styles.buttonText}>取消</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={saveSettings}>
                        <Text style={styles.buttonText}>保存</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </Modal>

              {/* 编辑消息 Modal */}
              <Modal visible={!!editingMsg} animationType="fade" transparent={true} onRequestClose={() => setEditingMsg(null)}>
                <View style={styles.modalOverlay}>
                  <View style={styles.modalContent}>
                    <Text style={styles.modalTitle}>✏️ 编辑消息</Text>
                    <TextInput style={[styles.modalInput, styles.multilineInput]} value={editText} onChangeText={setEditText} multiline={true} />
                    <View style={styles.modalButtonGroup}>
                      <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setEditingMsg(null)}>
                        <Text style={styles.buttonText}>取消</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={saveEditedMessage}>
                        <Text style={styles.buttonText}>保存</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </Modal>

            </KeyboardAvoidingView>
          </SafeAreaView>
        </View>
      </ImageBackground>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  bgImage: { flex: 1 },
  overlay: { flex: 1, backgroundColor: 'rgba(15, 15, 20, 0.65)' },
  container: { flex: 1 },
  header: { paddingHorizontal: 12, paddingVertical: 10, backgroundColor: 'rgba(30, 30, 40, 0.85)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' },
  headerTitleContainer: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  headerAvatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: '#fff' },
  headerTitle: { color: '#ffffff', fontSize: 15, fontWeight: 'bold' },
  headerSub: { color: '#aaa', fontSize: 11, marginTop: 1 },
  settingsButton: { backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  settingsButtonText: { color: '#fff', fontSize: 13, fontWeight: 'bold' },
  
  messageList: { padding: 16 },
  messageRow: { flexDirection: 'row', marginBottom: 16, alignItems: 'flex-start' },
  userRow: { flexDirection: 'row-reverse' },
  aiRow: { flexDirection: 'row' },
  avatar: { width: 40, height: 40, borderRadius: 20, marginHorizontal: 8 },
  speakerNameTag: { color: '#a29bfe', fontSize: 11, fontWeight: 'bold', marginBottom: 4, marginLeft: 2 },

  bubble: { padding: 12, borderRadius: 16 },
  userBubble: { backgroundColor: 'rgba(108, 92, 231, 0.88)', borderTopRightRadius: 2 },
  aiBubble: { backgroundColor: 'rgba(43, 43, 54, 0.88)', borderTopLeftRadius: 2 },
  userText: { color: '#ffffff', fontSize: 16 },
  aiText: { color: '#e1e1e6', fontSize: 16 },
  actionText: { fontStyle: 'italic', color: '#b0b0c2' },

  swipeBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  swipeBtn: { paddingHorizontal: 8, paddingVertical: 2 },
  swipeBtnText: { color: '#a29bfe', fontSize: 12, fontWeight: 'bold' },
  disabledSwipeText: { color: '#555' },
  swipeCounter: { color: '#aaa', fontSize: 11, marginHorizontal: 6 },
  
  speechBtn: { backgroundColor: 'rgba(108, 92, 231, 0.25)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#6c5ce7' },
  speechBtnText: { color: '#a29bfe', fontSize: 11, fontWeight: 'bold' },

  regenContainer: { alignItems: 'center', marginBottom: 8 },
  regenButton: { backgroundColor: 'rgba(43, 43, 54, 0.9)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: '#6c5ce7' },
  regenButtonText: { color: '#a29bfe', fontSize: 13, fontWeight: '600' },

  speakerSelectBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(30, 30, 45, 0.95)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  speakerBarLabel: { color: '#aaa', fontSize: 12, marginRight: 6 },
  speakerChip: { backgroundColor: '#1e1e28', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, marginRight: 6, borderWidth: 1, borderColor: '#3a3a4c' },
  activeSpeakerChip: { backgroundColor: '#6c5ce7', borderColor: '#a29bfe' },
  speakerChipText: { color: '#aaa', fontSize: 12 },
  activeSpeakerChipText: { color: '#fff', fontWeight: 'bold' },

  quickBar: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(20, 20, 30, 0.8)' },
  quickChip: { backgroundColor: 'rgba(108, 92, 231, 0.3)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, marginRight: 8, borderWidth: 1, borderColor: 'rgba(108, 92, 231, 0.6)' },
  quickChipText: { color: '#a29bfe', fontSize: 12, fontWeight: '600' },

  inputContainer: { flexDirection: 'row', padding: 12, backgroundColor: 'rgba(30, 30, 40, 0.9)', alignItems: 'center' },
  input: { flex: 1, backgroundColor: 'rgba(15, 15, 20, 0.8)', color: '#fff', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16 },
  sendButton: { marginLeft: 10, backgroundColor: '#6c5ce7', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20 },
  sendButtonText: { color: '#fff', fontWeight: 'bold' },
  
  loreCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1e1e24', padding: 10, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#3a3a4c' },
  loreCardKeys: { color: '#a29bfe', fontSize: 14, fontWeight: 'bold' },
  loreCardContent: { color: '#aaa', fontSize: 12, marginTop: 4 },
  loreOwnerTag: { color: '#26de81', fontSize: 10, fontWeight: 'bold', backgroundColor: '#26de8122', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },

  charCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1e1e24', padding: 10, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#3a3a4c' },
  activeCharCard: { borderColor: '#6c5ce7', backgroundColor: '#2b2b3b' },
  charCardAvatar: { width: 40, height: 40, borderRadius: 20, marginRight: 10 },
  charCardName: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  charCardGreeting: { color: '#aaa', fontSize: 12, marginTop: 2 },
  editCharBtn: { backgroundColor: '#3a3a4c', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, marginLeft: 6 },
  editCharBtnText: { color: '#fff', fontSize: 12 },

  importBtn: { backgroundColor: '#26de8122', padding: 11, borderRadius: 10, alignItems: 'center', marginBottom: 8, borderWidth: 1, borderColor: '#26de81' },
  importBtnText: { color: '#26de81', fontWeight: 'bold', fontSize: 13 },

  createCharBtn: { backgroundColor: '#6c5ce722', padding: 11, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#6c5ce7' },
  createCharBtnText: { color: '#a29bfe', fontWeight: 'bold', fontSize: 13 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#2b2b36', borderRadius: 16, padding: 20, maxHeight: '85%' },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
  label: { color: '#aaa', fontSize: 14, marginTop: 12, marginBottom: 6 },
  modalInput: { backgroundColor: '#1e1e24', color: '#fff', borderRadius: 8, padding: 12, fontSize: 14, borderWidth: 1, borderColor: '#3a3a4c' },
  inputWithBtnRow: { flexDirection: 'row', alignItems: 'center' },
  pickImgBtn: { backgroundColor: '#6c5ce7', paddingHorizontal: 12, paddingVertical: 12, borderRadius: 8, marginLeft: 8 },
  pickImgBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  multilineInput: { height: 80, textAlignVertical: 'top' },
  clearButton: { marginTop: 20, backgroundColor: '#e74c3c22', padding: 10, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#e74c3c' },
  clearButtonText: { color: '#e74c3c', fontSize: 14, fontWeight: 'bold' },
  modalButtonGroup: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  modalButton: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginHorizontal: 6 },
  cancelButton: { backgroundColor: '#4a4a5a' },
  saveButton: { backgroundColor: '#6c5ce7' },
  buttonText: { color: '#fff', fontWeight: 'bold' }
});