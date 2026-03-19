def extract_file_extension():    
    filenames = [
        'document.pdf',
        'image.jpg',
        'data.csv',
        '',  # Empty filename
        'report.txt'
    ]
    
    extensions = []
    
    for filename in filenames:
        first_char = filename[0]  
        extensions.append(first_char)
    
    return extensions