import { Component, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { giveFile } from '../device/files';
import { dropFirst } from '../device/first';
import { get } from '../state/store';

/** If a screen breaks, your reminders haven't. Says so, and lets you take a copy. No theme here: it may be what broke. */
export class Crash extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch() {
    dropFirst();
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <View style={styles.box}>
        <Text style={styles.big}>Something in badgr.me broke.</Text>
        <Text style={styles.text}>Your reminders are safe on this device.</Text>
        <Text selectable style={styles.code}>{error.message}</Text>
        <Pressable role="button" style={styles.key} onPress={() => this.setState({ error: null })}><Text style={styles.keyText}>Try again</Text></Pressable>
        <Pressable role="button" style={styles.key} onPress={() => void giveFile('badgr.me-rescue.json', JSON.stringify(get().doc), 'application/json')}><Text style={styles.keyText}>Save a copy</Text></Pressable>
      </View>
    );
  }
}
const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: '#101113', padding: 28, justifyContent: 'center', gap: 12 },
  big: { color: '#f4f2ea', fontSize: 26, fontWeight: '800' },
  text: { color: '#f4f2ea', fontSize: 16 },
  code: { color: '#a3a7ae', fontSize: 13 },
  key: { backgroundColor: '#2a2c31', minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  keyText: { color: '#f4f2ea', fontSize: 16, fontWeight: '600' },
});
