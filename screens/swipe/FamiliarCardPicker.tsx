import React, { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { cardIdentityKey, type SwipeCardCategory } from "../../data/swipeDecks/cardMetadata";
import type { SwipeDeckCard } from "../../data/swipeDecks/types";
import { familiarChoices, filterChoices, mediaLabels } from "./familiarCards";

type Props = {
  remaining: readonly SwipeDeckCard[];
  current: SwipeDeckCard;
  onPick: (card: SwipeDeckCard) => void;
};

export function FamiliarCardPicker({ remaining, current, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const choices = useMemo(() => familiarChoices(remaining, current), [remaining, current]);
  if (!choices.length) return null;
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.button}>
        <Text style={styles.action}>Find a title I know</Text>
      </Pressable>
      {open && (
        <Modal transparent visible animationType="fade" onRequestClose={() => setOpen(false)}>
          <TitleList choices={choices} close={() => setOpen(false)} onPick={card => {
            setOpen(false);
            onPick(card);
          }} />
        </Modal>
      )}
    </>
  );
}

function TitleList({ choices, close, onPick }: {
  choices: ReturnType<typeof familiarChoices>;
  close: () => void;
  onPick: Props["onPick"];
}) {
  const [query, setQuery] = useState("");
  const [medium, setMedium] = useState<SwipeCardCategory>();
  const media = useMemo(() => [...new Set(choices.map(choice => choice.medium))], [choices]);
  const results = filterChoices(choices, query, medium);
  return (
    <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.panel} accessibilityViewIsModal>
        <View style={styles.row}>
          <Text accessibilityRole="header" style={styles.heading}>Pick a card</Text>
          <Pressable accessibilityRole="button" style={styles.back} onPress={close}>
            <Text style={styles.action}>Back to swiping</Text>
          </Pressable>
        </View>
        <Text style={styles.help}>Choose a title you know. You can like, dislike or skip it next.</Text>
        <TextInput accessibilityLabel="Search remaining titles" placeholder="Search titles" placeholderTextColor="#a8bed5"
          style={styles.input} value={query} onChangeText={setQuery} autoCorrect={false} />
        {media.length > 1 && (
          <ScrollView horizontal keyboardShouldPersistTaps="handled" style={styles.tabs} contentContainerStyle={styles.filters}>
            {[undefined, ...media].map(value => (
              <Pressable key={value ?? "all"} accessibilityRole="button" accessibilityState={{ selected: value === medium }}
                style={[styles.button, value === medium && styles.selected]} onPress={() => setMedium(value)}>
                <Text style={styles.action}>{value ? mediaLabels[value] : "All"}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <FlatList data={results} keyboardShouldPersistTaps="handled" keyExtractor={item => cardIdentityKey(item.card)}
          ListEmptyComponent={<Text style={styles.help}>No matches here. Try another title or go back to swiping.</Text>}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => onPick(item.card)} style={styles.choice}>
              <Text style={styles.title}>{item.card.title}</Text>
              <Text style={styles.medium}>{mediaLabels[item.medium]}</Text>
            </Pressable>
          )} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "#679aba", backgroundColor: "#102c44" },
  action: { color: "#e5f5ff", fontWeight: "700", fontSize: 14 },
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,7,17,0.82)" },
  panel: { width: "94%", height: "90%", maxWidth: 520, maxHeight: 640, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#0b1e33", borderRadius: 18 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" },
  back: { minHeight: 44, justifyContent: "center" },
  heading: { color: "#fff", fontWeight: "800", fontSize: 20 },
  help: { color: "#c6d9eb", fontSize: 15, marginVertical: 6 },
  input: { color: "#fff", borderColor: "#679aba", borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, minHeight: 44, fontSize: 16, marginVertical: 6 },
  tabs: { flexGrow: 0, flexShrink: 0 },
  filters: { gap: 6, paddingVertical: 4 },
  selected: { backgroundColor: "#165b79", borderColor: "#93dcff" },
  choice: { minHeight: 52, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderColor: "#28455f" },
  title: { flex: 1, color: "#fff", fontWeight: "600", fontSize: 16 },
  medium: { color: "#a9cbe0", fontSize: 13 },
});
