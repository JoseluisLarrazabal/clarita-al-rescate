import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { reportKind } from '@clarita/shared';

export default function App() {
  return (
    <View style={styles.container}>
      <Text>Clarita al Rescate ({reportKind.options.join(', ')})</Text>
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
  },
});
