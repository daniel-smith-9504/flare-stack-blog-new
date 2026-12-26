import { NodeSelection } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { schemaAttachment } from "@/features/posts/editor/schema";
import { findNode } from "../insertion";
import { AttachmentView } from "./attachment-view";

export const ATTACHMENT = "attachment";

export interface AttachmentAttrs {
  url: string;
  fileName: string;
  sizeInBytes: number;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    attachmentEditing: {
      /**
       * Inserts an archive attachment block in place of an empty line, or
       * else at the selection, and selects it.
       */
      insertAttachment: (attrs: AttachmentAttrs) => ReturnType;
    };
  }
}

export const AttachmentEditing = schemaAttachment.extend({
  addNodeView() {
    return ReactNodeViewRenderer(AttachmentView, {
      // The card's link and remove button handle their own events.
      stopEvent: ({ event }) =>
        event.target instanceof Element &&
        event.target.closest("a,button") !== null,
    });
  },

  addCommands() {
    return {
      insertAttachment:
        (attrs) =>
        ({ editor, tr, dispatch }) => {
          const nodeType = tr.doc.type.schema.nodes[ATTACHMENT];
          if (!editor.isEditable || !nodeType) return false;
          if (!dispatch) return true;

          const { empty, $from } = tr.selection;
          const node = nodeType.create(attrs);
          const host = $from.depth > 0 ? $from.node(-1) : null;
          const replacesEmptyLine =
            empty &&
            $from.parent.isTextblock &&
            $from.parent.content.size === 0 &&
            host?.canReplaceWith(
              $from.index(-1),
              $from.indexAfter(-1),
              nodeType,
            );
          if (replacesEmptyLine) {
            tr.replaceWith($from.before(), $from.after(), node);
          } else {
            tr.replaceSelectionWith(node, false);
          }

          const pos = findNode(tr, node);
          if (pos >= 0) tr.setSelection(NodeSelection.create(tr.doc, pos));
          dispatch(tr.scrollIntoView());
          return true;
        },
    };
  },
});
