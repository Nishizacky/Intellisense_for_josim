import * as vscode from "vscode";

// 括弧内のスペースを無視して1つの単語としてまとめる字句解析（トークナイザ）
function tokenizeLine(line: string): string[] {
    let tokens: string[] = [];
    let currentToken = "";
    let depth = 0;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '(') depth++;
        if (char === ')') depth--;

        // 括弧の「外」にある空白文字でトークンを区切る
        if (char.match(/\s/) && depth === 0) {
            if (currentToken.length > 0) {
                tokens.push(currentToken);
                currentToken = "";
            }
        } else {
            // ★追加：括弧の「中」にある空白文字の処理
            if (char.match(/\s/)) {
                // 連続するスペースを防ぐため、末尾が既にスペースならスキップ
                if (!currentToken.endsWith(" ")) {
                    currentToken += " ";
                }
            } else {
                currentToken += char;
            }
        }
    }
    // 行末の最後のトークンを追加
    if (currentToken.length > 0) {
        tokens.push(currentToken);
    }
    return tokens;
}

export function jsmFormatter(document: vscode.TextDocument) {
    const spaceConfig = vscode.workspace.getConfiguration('formatter');
    const spaceAmount = spaceConfig.get<number>("wordSpacing", 2);
    const fullText = document.getText();
    
    // OSの改行コードを判定（再結合時に使用）
    const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";

    // .end以降は一切干渉しない（\r?\n でWindows/Mac両方の改行に対応）
    const linesAll = fullText.split(/\r?\n/);
    let endIndex = linesAll.findIndex(line => /^\s*\.end(\s|$)/i.test(line));
    let beforeEndText = "";
    let afterEndText = "";

    if (endIndex === -1) {
        beforeEndText = fullText;
    } else {
        beforeEndText = linesAll.slice(0, endIndex).join(eol);
        afterEndText = linesAll.slice(endIndex).join(eol);
    }

    // 2回以上の改行でブロック分割（正規表現で柔軟に分割）
    const blocks = beforeEndText.split(/(?:\r?\n){2,}/);
    let formattedBlocks: string[] = [];

    for (let block of blocks) {
        // ブロック内の行を取得
        const blockLines = block.split(/\r?\n/);
        let lines: { original: string, words: string[] | null }[] = [];
        let maxColumns = 0;

        for (let singleLine of blockLines) {
            // コメント(*, #)、継続行(+)、コントロール文(.)、または空行はスキップ
            let regex = /^\s*(\.|\*|#|\+)/;
            if (regex.test(singleLine) || singleLine.trim() === "") {
                lines.push({ original: singleLine, words: null });
                continue;
            }
            
            // トークンに分割して保持
            let words = tokenizeLine(singleLine);
            lines.push({ original: singleLine, words });
            maxColumns = Math.max(maxColumns, words.length);
        }

        // 各列の最大幅を計算
        let columnWidths = new Array(maxColumns).fill(0);
        for (let line of lines) {
            if (line.words) {
                for (let j = 0; j < line.words.length - 1; j++) {
                    columnWidths[j] = Math.max(columnWidths[j], line.words[j].length);
                }
            }
        }

        // フォーマット実行（再構築）
        let formattedLines: string[] = [];
        for (let line of lines) {
            if (!line.words) {
                formattedLines.push(line.original);
                continue;
            }
            
            let newline = "";
            if (line.words.length > 0) {
                for (let j = 0; j < line.words.length - 1; j++) {
                    newline += line.words[j];
                    // 列幅の最大値 - 自身の文字数 + 指定されたスペース量
                    let spacesToAdd = columnWidths[j] - line.words[j].length + spaceAmount;
                    newline += " ".repeat(spacesToAdd);
                }
                // 最後の単語にはスペースを追加しない
                newline += line.words[line.words.length - 1];
            }
            formattedLines.push(newline);
        }
        formattedBlocks.push(formattedLines.join(eol));
    }

    // フォーマット済みブロックを空行1行で結合
    let formattedText = formattedBlocks.join(eol + eol);

    // .end以降はそのまま結合
    if (afterEndText.length > 0) {
        // 全体が空でなければ改行を挟んでから繋ぐ
        formattedText = formattedText ? formattedText + eol + afterEndText : afterEndText;
    }

    // 全体を1つのTextEditで置換
    return [vscode.TextEdit.replace(
        new vscode.Range(
            document.positionAt(0),
            document.positionAt(fullText.length)
        ),
        formattedText
    )];
}