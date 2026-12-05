import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import type { PaymentProvider } from '@crevo/shared';

const storeProviders: PaymentProvider[] = ['app_store', 'google_play'];

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Crevo</Text>
      <Text>Каркас мобильного приложения</Text>
      <Text>Оплата в приложении: {storeProviders.join(', ')}</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  title: { fontSize: 28, fontWeight: '700' },
});
