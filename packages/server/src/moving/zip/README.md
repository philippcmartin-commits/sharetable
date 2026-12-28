# zip

ZIP files by hand, because one from outside can be made to do harm. Start at `parcel.ts` for reading and `outgoing.ts` for writing.

| File | Job |
|---|---|
| `format.ts` | The numbers of the format, our limits, and `BrokenZip` |
| `names.ts` | Which names of files are taken: nothing with `..`, absolute, or special in Windows |
| `directory.ts` | The list of files at the end, checked against each file before anything is unpacked |
| `read.ts` | The content of one file, with its size and checksum |
| `parcel.ts` | A ZIP file as a parcel: what belongs to one, its description, and unpacking it |
| `write.ts` | `ZipWriter`: one file after the other |
| `pack.ts` | A parcel in a folder becomes a ZIP file |
| `about.ts` | The text that explains the ZIP file to whoever opens it without us |
| `outgoing.ts` | `Outgoing`: bases that people have packed, who may fetch them, and until when |

## Rules

- **Nothing is unpacked before the whole list is checked:** entries must not overlap, leave the file or have the same name twice, ignoring capitals.
- **Only what a parcel has is unpacked,** into names that we have checked. Everything else in the ZIP file is passed over.
- More than 250 times its packed size is refused once it is above 10 MB. What comes out is counted while it comes, whatever the list says.
- Only "stored" and "deflate", no passwords, no several parts, at most 4 GB and 65,534 files.
