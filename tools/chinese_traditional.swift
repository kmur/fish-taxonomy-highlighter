import Foundation
let input = FileHandle.standardInput.readDataToEndOfFile()
let dict = try JSONSerialization.jsonObject(with: input) as! [String:String]
let out = dict.mapValues { $0.applyingTransform(StringTransform("Hans-Hant"), reverse: false) ?? $0 }
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:out))
